import { useContext, useLayoutEffect, useRef, useState } from 'react'
import {
  createAutoAckPresenceCheck,
  isPresenceConfirmed,
  subscribeAutoAckPresenceSignals
} from '@/attention/agent-auto-ack-presence'
import { acknowledgeViewedAutoAckTarget } from '@/attention/agent-auto-ack-surfaces'
import {
  captureAgentSubjectReads,
  subscribeStructuredAttentionViews,
  type StructuredSubjectRead
} from '@/attention/agent-subject-read-actions'
import { isOrcaWindowForegroundFocused } from '@/attention/orca-window-foreground-focus'
import { useOrcaWindowForegroundFocused } from '@/attention/use-orca-window-foreground-focused'
import { withBotSessions } from '@/components/bots/bot-background-sessions'
import { NativeChatViewTabContext } from '@/components/native-chat/pane/ownership/native-chat-view-memory'
import { useNativeChatPaneShown } from '@/components/native-chat/pane/ownership/native-chat-pane-lifetime'
import { findStructuredAgentSessionReadOwner } from '@/components/native-chat/session/structured/read/structured-agent-session-read-owner-registry'
import { nativeChatFindIsSettled } from '@/components/native-chat/viewport/find/native-chat-host-find'
import { readWindowActive, useWindowActive } from '@/lib/window-activity/use-window-active'
import { workspaceIsProvenLocal } from '@/lib/workspace/ownership/recorded-workspace-owner'
import { useAppStore } from '@/store'
import { readWebChatMark } from '@/store/slices/agent-status/structured-sessions/chat-read-mark-aliases'
import { onScreenHostId } from '@/store/slices/workspace-attention/workspace-unread-flag-reads'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import type { Bot } from '../../../../../shared/bot-types'
import { isBotHomeTab, isLocalBotChatTab } from '../../../../../shared/bots/bot-home-tab'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { composeWorktreeHostIdentity } from '../../../../../shared/worktree/host-qualified-identity'
import { isRootAgentJournalItem } from '../../../../../shared/agent-session/journal/agent-session-journal-producer'
import { readAgentJournalTurn } from '../../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { rootAssistantProse } from '../../../../../shared/agent-session/requests/structured-agent-session-latest-request'
import {
  chatPaneKey,
  projectStructuredAgentSessionStatusState
} from '../../../../../shared/agent-session/view/structured-agent-session-projection'

// A native view notification can precede the DOM commit. Only accept the finished Home turn.
function replyAt(read: StructuredSubjectRead) {
  const snapshot = findStructuredAgentSessionReadOwner(read.sessionId, read.target)?.getSnapshot()
  if (!snapshot?.current || read.target.kind !== 'local' || read.intent) {
    return null
  }
  const { items, cursor, submissions, fence, status } = snapshot.state
  if (
    status !== 'ready' ||
    cursor?.epoch !== read.observedCursor.epoch ||
    cursor.sequence !== read.observedCursor.sequence
  ) {
    return null
  }
  const { latestRequest, summary } = projectStructuredAgentSessionStatusState(
    items,
    submissions,
    fence ?? undefined
  )
  if (summary.status !== 'idle' || latestRequest?.outcome !== 'success') {
    return null
  }
  const row = items.findLast((item) => item.body.kind === 'message' && isRootAgentJournalItem(item))
  if (row?.turnScope?.kind !== 'turn' || row.shortened || !nativeChatFindIsSettled(row)) {
    return null
  }
  const { turnItemId } = row.turnScope
  const turn = items.findLast((item) => item.itemId === turnItemId)
  return readAgentJournalTurn(turn?.body)?.turnId === latestRequest.id &&
    rootAssistantProse(row).trim()
    ? { id: row.itemId, revision: row.revision }
    : null
}

// A virtual row can be overscan, an old revision, or only the start of a paced reply.
function visibleReply(root: Element, reply: { id: string; revision: number }) {
  const body = root.querySelector<HTMLElement>(
    `[data-native-chat-scroll] [data-native-chat-find-entry="${CSS.escape(reply.id)}"]`
  )
  if (
    !body ||
    body.closest<HTMLElement>('[data-native-chat-message-id]')?.dataset.nativeChatMessageId !==
      reply.id ||
    body.closest('[aria-hidden="true"], [inert], [data-state="closed"]') ||
    body.dataset.nativeChatDrawnRevision !== String(reply.revision) ||
    body.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
  ) {
    return false
  }
  const { left, width, bottom, height } = body.getBoundingClientRect()
  const hit = document.elementFromPoint(left + width / 2, bottom - Math.min(8, height / 2))
  return width > 0 && height > 0 && body.contains(hit)
}

export function DirectHomeRead({ bot }: { bot: Bot }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const view = useContext(NativeChatViewTabContext)
  const [profile] = useState(() => useAppStore.getState().activeOrcaProfileId)
  const shown = useNativeChatPaneShown()
  const active = useWindowActive(shown && !!view)
  const focused = useOrcaWindowForegroundFocused(active)
  const sessionId = bot.chatSessionId
  const subject = chatPaneKey(sessionId ?? '')
  const marker = useAppStoreEntry('unreadAgentCompletionPanes', subject)

  useLayoutEffect(() => {
    const root = anchor.current?.closest('[data-native-chat-root]')
    if (!root || !view || !sessionId || !profile || !focused || !marker) {
      return
    }
    const { tabId, worktreeId, conversation } = view
    if (
      worktreeId !== folderWorkspaceKey(bot.folderWorkspaceId) ||
      conversation !== `local:${sessionId}`
    ) {
      return
    }
    let seen: StructuredSubjectRead | undefined
    let reply: ReturnType<typeof replyAt> = null
    let frame: number | undefined
    let handled = false
    let waitingForPresence = false
    const read = () => {
      waitingForPresence = false
      if (
        handled ||
        !seen ||
        !reply ||
        !readWindowActive() ||
        !isOrcaWindowForegroundFocused() ||
        root.closest<HTMLElement>('[data-office-chat]')?.dataset.officeChat !== `dm:${bot.id}` ||
        !visibleReply(root, reply)
      ) {
        return
      }
      const state = useAppStore.getState()
      const tab = state.unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
      const local = workspaceIsProvenLocal(state, worktreeId)
      const identity = composeWorktreeHostIdentity('local', worktreeId)
      if (
        state.activeView !== 'office' ||
        state.activeOrcaProfileId !== profile ||
        !state.workspaceSessionReady ||
        (onScreenHostId(state, worktreeId) ?? 'local') !== 'local' ||
        !local ||
        !state.unreadAgentCompletionPanes[subject] ||
        selectFolderWorkspaces(state).filter((row) => row.id === bot.folderWorkspaceId).length !==
          1 ||
        !tab ||
        tab.worktreeId !== worktreeId ||
        tab.agentSessionAgent !== bot.agent ||
        !isLocalBotChatTab(tab, bot, () => local) ||
        !isBotHomeTab(tab, bot) ||
        state.workspacesMarkedUnreadByUser[identity] ||
        readWebChatMark(state, 'manuallyUnreadTurnsByPaneKey', subject) !== undefined
      ) {
        return
      }
      const tabs = withBotSessions(state.unifiedTabsByWorktree)
      const owners = tabs.filter((t) => t.entityId === sessionId || t.id === tabId)
      if (
        owners.length !== 1 ||
        owners[0].id !== tabId ||
        owners[0].entityId !== sessionId ||
        owners[0].worktreeId !== worktreeId
      ) {
        return
      }
      // The native marker path preserves old and manual workspace flags. Tabless bot sessions
      // can also have news, even while absent from the workspace's visible tab list.
      const sibling = tabs.some(
        (t) =>
          t.worktreeId === worktreeId &&
          t.entityId !== sessionId &&
          state.unreadAgentCompletionPanes[chatPaneKey(t.entityId)]
      )
      // Read-only upper bound from the bridge, including newer alerts the transcript has not caught up to.
      // Never emit this explicit capture. Only the pinned on-screen read can reach acknowledgement.
      const edge = captureAgentSubjectReads([subject], 'explicit')[0]?.structured
      if (
        edge?.target.kind !== 'local' ||
        edge.sessionId !== sessionId ||
        edge.observationKey !== seen.observationKey ||
        edge.observedCursor.epoch !== seen.observedCursor.epoch ||
        edge.observedCursor.sequence !== seen.observedCursor.sequence ||
        !findStructuredAgentSessionReadOwner(sessionId, seen.target)?.getSnapshot().current
      ) {
        return
      }
      handled = true
      const target = { tabId, worktreeId, sessionId, surfaceKind: 'structured' as const }
      acknowledgeViewedAutoAckTarget(state, target, {
        readViewed: true,
        reads: [{ subjectKey: subject, structured: seen }]
      })
      state.readOnScreenAttention(
        { workspaceIds: sibling ? [] : [worktreeId], targets: [target] },
        { screenArrived: false, markersRead: true }
      )
    }
    const presence = createAutoAckPresenceCheck(async () => {
      const pending = seen
      const away = await window.api.notifications.getDesktopAwayState()
      return seen === pending ? away : undefined
    }, read)
    const schedule = () => {
      if (frame === undefined && !handled && reply) {
        frame = window.requestAnimationFrame(() => {
          frame = undefined
          if (isPresenceConfirmed()) {
            read()
          } else {
            waitingForPresence = true
            presence.request()
          }
        })
      }
    }
    const observe = (viewed: StructuredSubjectRead | undefined) => {
      if (viewed?.sessionId === sessionId && viewed.target.kind === 'local') {
        seen = viewed
        reply = replyAt(viewed)
        schedule()
      }
    }
    const stop = subscribeStructuredAttentionViews(observe)
    // Focus can return without another journal change. Reuse the native bridge's current view.
    observe(captureAgentSubjectReads([subject])[0]?.structured)
    const changes = new MutationObserver(schedule)
    changes.observe(root.querySelector('[data-native-chat-scroll]') ?? root, {
      childList: true,
      attributeFilter: ['data-native-chat-drawn-revision', 'data-native-chat-message-id'],
      subtree: true
    })
    root.addEventListener('scroll', schedule, true)
    const unlisten = subscribeAutoAckPresenceSignals(schedule, () => {
      if (waitingForPresence) {
        schedule()
      }
    })
    return () => {
      stop()
      unlisten()
      presence.dispose()
      changes.disconnect()
      root.removeEventListener('scroll', schedule, true)
      if (frame !== undefined) {
        window.cancelAnimationFrame(frame)
      }
    }
  }, [view, profile, focused, marker, subject, sessionId, bot])
  return <span ref={anchor} hidden />
}
