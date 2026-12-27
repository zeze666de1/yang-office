import { useEffect, useEffectEvent, useRef } from 'react'
import { useBotGroupFileContexts } from '@/components/bots/BotGroupTranscriptOwner'
import { botGroupRoomConcerned } from '../../../../../shared/bots/bot-change-scope'
import { botGroupCompletedReply, type BotGroup } from '../../../../../shared/bots/bot-group'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import type { Bot } from '../../../../../shared/bot-types'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { isPathOutsideAllowedDirectoriesError } from '../../../../../shared/file-access/local-file-access'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { callBotRpc } from '@/lib/bot-hosts'
import { catchUpRoom, parseCursor } from './room-cursor'
import { deliveryDirectories, deliverySources } from './delivery-sources'
import { onManualReceipt, reportIssue, updateDesk } from './inbox-store'
import { deliveryLinks } from './room-receipts'
import { forgetRoom, signalRoom } from './room-signals'
import { observePaperReplies } from '../workshop/paper-alert'

const start = Date.now()
const fileKey = (source: { operation: string; original: string }) =>
  JSON.stringify([source.operation, source.original])
export function RoomCollector({
  group,
  threadId,
  bots
}: {
  group: BotGroup
  threadId?: string
  bots: readonly Bot[]
}) {
  const groupId = group.id
  const room = threadId ?? groupId
  const key = `yang.office.deliveries.v1:${groupId}:${threadId ?? ''}`
  const files = useBotGroupFileContexts(bots, group, `office-room:${room}`)
  const ready = [...files.keys()].sort().join(',')
  const again = useRef<(() => void) | null>(null)
  // Don't keep reopening the same out-of-project file on every streamed group event.
  // Keep the operation on the existing retry cursor until picked or the workspace reconnects.
  const outside = useRef(new Set<string>())
  // A still-unwritten sibling keeps this turn on the retry cursor, not its known folders.
  const folders = useRef(new Map<string, Set<string>>())
  const collect = useEffectEvent(async (signal: AbortSignal) => {
    const args = { groupId, threadId }
    const result = await catchUpRoom({
      ...args,
      start,
      cursor: parseCursor(localStorage.getItem(key)),
      read: async (beforeSequence) => {
        signal.throwIfAborted()
        const page = await callBotGroupRpc<BotGroupTranscript>(group, 'bots.groups.read', {
          ...args,
          beforeSequence
        })
        signal.throwIfAborted()
        if (beforeSequence === undefined && page.group.id === group.id) {
          signalRoom(group, threadId, page.messages)
          if (!threadId) {
            observePaperReplies(page)
          }
        }
        return page
      },
      collect: async (turn) => {
        signal.throwIfAborted()
        const context = files.get(turn.botId)?.fileLinkContext
        const items =
          turn.frozenItems ??
          (
            await callBotRpc<{ items: AgentJournalRenderItem[] }>(
              group,
              'bots.groups.turnRows',
              {
                ...args,
                operationId: turn.operationId
              },
              { signal, abortableLocal: true }
            )
          ).items
        let incomplete = false
        const sources = deliverySources(room, turn, items, context)
        const directories = folders.current.get(turn.operationId) ?? new Set<string>()
        const paths = sources
          .filter(
            (s) => !s.image && !directories.has(s.original) && !outside.current.has(fileKey(s))
          )
          .map((s) => s.original)
        for (const path of await deliveryDirectories(paths, signal)) {
          directories.add(path)
        }
        signal.throwIfAborted()
        for (const source of sources) {
          if (!source.image && directories.has(source.original)) {
            continue
          }
          signal.throwIfAborted()
          if (outside.current.size && outside.current.has(fileKey(source))) {
            incomplete = true
            continue
          }
          try {
            await updateDesk({ action: 'save', source })
          } catch (error) {
            if (isPathOutsideAllowedDirectoriesError(error)) {
              outside.current.add(fileKey(source))
            }
            incomplete = true
          }
        }
        if (incomplete) {
          if (directories.size) {
            folders.current.set(turn.operationId, directories)
          }
          throw new Error('仍有交件待核')
        }
        folders.current.delete(turn.operationId)
        if (
          !context &&
          deliveryLinks({ ...turn, reply: botGroupCompletedReply(items)?.full ?? turn.reply })
            .length
        ) {
          throw new Error('等待工作区')
        }
      }
    })
    signal.throwIfAborted()
    localStorage.setItem(key, JSON.stringify(result.cursor))
    reportIssue(
      key,
      result.failed
        ? `${group.name} · ${result.failed} 条回复有待收件，请在「本群交件」里查看。`
        : null
    )
    if (result.blocked) {
      reportIssue(`${key}-work`, `${group.name} · 有工作未成功，请回原群查看回执。`)
    } else if (result.completed) {
      reportIssue(`${key}-work`, null)
    }
  })
  useEffect(() => {
    const abort = new AbortController()
    let busy = false
    let dirty = false
    const run = () => {
      if (abort.signal.aborted) {
        return
      }
      if (busy) {
        dirty = true
        return
      }
      busy = true
      void collect(abort.signal)
        .catch(() => {
          if (!abort.signal.aborted) {
            reportIssue(key, `${group.name} · 群记录暂时无法核对。`)
          }
        })
        .finally(() => {
          busy = false
          if (dirty) {
            dirty = false
            run()
          }
        })
    }
    again.current = run
    const received = onManualReceipt((source) => {
      if (source.room === room) {
        outside.current.delete(fileKey(source))
        run()
      }
    })
    const off = onBotsChanged(
      (_, scope) => {
        if (botGroupRoomConcerned(scope, groupId)) {
          run()
        }
      },
      group.hostId,
      { kinds: ['groups'] }
    )
    const visible = () => {
      if (document.visibilityState === 'visible') {
        run()
      }
    }
    const reconnect = () => {
      outside.current.clear()
      folders.current.clear()
      run()
    }
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', visible)
    return () => {
      abort.abort()
      forgetRoom(room)
      again.current = null
      off()
      received()
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', visible)
      reportIssue(key, null)
      reportIssue(`${key}-work`, null)
    }
  }, [key, groupId, group.hostId, group.name, room])
  useEffect(() => {
    outside.current.clear()
    folders.current.clear()
    again.current?.()
  }, [ready, key, group.name, group.hostId, groupId])
  return null
}
