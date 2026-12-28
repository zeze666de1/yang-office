import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import NativeChatView from '@/components/native-chat/NativeChatView'
import { NativeChatPaneLifetime } from '@/components/native-chat/pane/ownership/native-chat-pane-lifetime'
import { ChatLanguage } from './ChatLanguage'
import { NativeChatHostOutageOwner } from '@/components/native-chat/host-access/native-chat-host-outage-owner'
import { NativeChatComposerEditorOwner } from '@/components/native-chat/composer/editor/native-chat-composer-editor-owner'
import { botErrorText } from '@/components/bots/bot-presentation'
import { useAppStore } from '@/store'
import { useAppStoreEntry, useAppStoreFields } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { workspaceIsProvenLocal } from '@/lib/workspace/ownership/recorded-workspace-owner'
import { openBotChat } from '@/lib/bot-catalog'
import { botTarget, botRefKey, type BotRef } from '@/lib/bot-hosts'
import type { Bot } from '../../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { structuredAgentSessionTabId } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { isHostedBotChatTab } from '../../../../../shared/bots/bot-home-tab'
import { DirectHomeRead } from './DirectHomeRead'
import { RoomTools } from './RoomTools'
import { restoreHomeDraft } from './restore-home-draft'

const opening = new Map<string, Promise<string>>()

// The host can create the first Home. Share that request across rapid remounts.
function ensureHome(bot: BotRef) {
  const key = JSON.stringify([useAppStore.getState().activeOrcaProfileId, botRefKey(bot)])
  const pending = opening.get(key)
  if (pending) {
    return pending
  }
  const result = openBotChat(bot).finally(() => opening.delete(key))
  opening.set(key, result)
  return result
}

async function reopenHome(bot: Bot, sessionId: string, opened: (sid: string) => void) {
  const profile = useAppStore.getState().activeOrcaProfileId
  const sid = await ensureHome({ hostId: bot.hostId, id: bot.id })
  if (profile !== useAppStore.getState().activeOrcaProfileId) {
    return
  }
  restoreHomeDraft(bot, sessionId, sid, profile)
  opened(sid)
}

export default function DirectChat({ bot, label: displayLabel }: { bot: Bot; label?: string }) {
  const label = displayLabel ?? bot.name
  const { hostId, id, agent } = bot
  const [opened, setOpened] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [reopening, setReopening] = useState(false)
  const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
  // ChatWorkspace keys this pane by employee and catalog Home. A live host answer
  // wins over a stale catalog pointer until that catalog change remounts the pane.
  const sessionId = opened ?? bot.chatSessionId
  const local = useAppStoreFields(workspaceOwnerKeys, (s) => workspaceIsProvenLocal(s, worktreeId))
  const tab = useAppStoreEntry('unifiedTabsByWorktree', worktreeId, (tabs) =>
    tabs?.find((t) => t.entityId === sessionId && isHostedBotChatTab(t, bot, () => local))
  )
  const tabId = tab?.id ?? structuredAgentSessionTabId(sessionId ?? '')
  const viewTab = useMemo(
    () =>
      tab && sessionId
        ? {
            tabId,
            worktreeId,
            conversation: `${hostId}:${sessionId}`
          }
        : null,
    [tab, sessionId, tabId, worktreeId, hostId]
  )
  const needsHome = !sessionId
  useEffect(() => {
    if (!needsHome) {
      return
    }
    let current = true
    void ensureHome({ hostId, id }).then(
      (sid) => {
        if (current) {
          setError('')
          setOpened(sid)
        }
      },
      (cause) => {
        if (current) {
          setError(botErrorText(cause))
        }
      }
    )
    return () => {
      current = false
    }
  }, [hostId, id, attempt, needsHome])

  if (error && !sessionId) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-sm">
        <p role="alert" className="text-destructive">
          {error}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setError('')
            setAttempt((n) => n + 1)
          }}
        >
          重新打开单聊
        </Button>
      </div>
    )
  }
  if (!sessionId) {
    return (
      <div role="status" className="p-4 text-sm">
        正在确认{label}的主会话…
      </div>
    )
  }
  const target = botTarget(bot)
  return (
    <ChatLanguage tab={viewTab} bot={bot}>
      <NativeChatPaneLifetime key={`${sessionId}:${attempt}`} isVisible>
        <NativeChatHostOutageOwner target={target}>
          <NativeChatComposerEditorOwner>
            <NativeChatView
              mode="structured"
              renderRoomTools={({ agent: current, session, transport, composerRef, available }) => {
                if (
                  session.status === 'error' &&
                  session.readRefusal?.code === 'agent_session_identity_required' &&
                  session.readRefusal.details?.reason === 'recordMissing'
                ) {
                  return (
                    <div className="flex flex-wrap items-center gap-2 border-b p-2 text-sm">
                      <span className="min-w-0 flex-1">
                        若原记录仍找不到，将新开单聊。空白输入框会带回纯文字草稿，附件需重新添加。
                      </span>
                      <Button
                        size="sm"
                        disabled={reopening}
                        onClick={() => {
                          setReopening(true)
                          setError('')
                          void reopenHome(bot, sessionId, (sid) => {
                            setOpened(sid)
                            setAttempt((n) => n + 1)
                          })
                            .catch((cause) => setError(botErrorText(cause)))
                            .finally(() => setReopening(false))
                        }}
                      >
                        {reopening ? '正在核对…' : '重新打开单聊'}
                      </Button>
                      {error && <span role="alert">{error}</span>}
                    </div>
                  )
                }
                const ready =
                  available &&
                  session.readCurrent &&
                  !transport.sessionPending &&
                  !transport.sendBlockedReason &&
                  !session.sendOut
                return (
                  <>
                    {local &&
                      tab &&
                      sessionId === bot.chatSessionId &&
                      session.readCurrent &&
                      session.status === 'ready' && <DirectHomeRead bot={bot} />}
                    <RoomTools
                      key={sessionId}
                      personId={bot.id}
                      label={`${label} · 单聊`}
                      agent={current}
                      session={session}
                      direct={transport}
                      composerRef={composerRef}
                      attach={ready}
                      unavailable={
                        !ready
                          ? transport.sendBlockedReason || '请等会话就绪或先完成待答。'
                          : undefined
                      }
                    />
                  </>
                )
              }}
              tabId={tabId}
              groupId={tab?.groupId}
              sessionId={sessionId}
              agent={agent}
              target={target}
              isVisible
              isFocusedGroup
            />
          </NativeChatComposerEditorOwner>
        </NativeChatHostOutageOwner>
      </NativeChatPaneLifetime>
    </ChatLanguage>
  )
}
