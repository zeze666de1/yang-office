import { botTarget } from '@/lib/bot-hosts'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { botGroupReplyDraft } from '../../../../shared/bots/bot-group-mentions'
import { BotGroupTranscriptOwner, useBotGroupFileContexts } from './BotGroupTranscriptOwner'
import { useTranslate } from '@/i18n/use-translate'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { Button } from '@/components/ui/button'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { useBotGroupTranscript } from './use-bot-group-transcript'
import { useBotGroupRoomRead } from './use-bot-group-room-read'
import {
  botGroupOwnerMessageBlocks,
  botGroupRoom,
  findBotGroupRoom,
  type BotGroup,
  type BotGroupMessage
} from '../../../../shared/bots/bot-group'
import { NativeChatComposer } from '../native-chat/composer/NativeChatComposer'
import { NativeChatPaneFileDropSurface } from '../native-chat/attachments/intake/NativeChatPaneFileDropSurface'
import { useBotGroupComposerRoom, useBotGroupRoomNotices } from './use-bot-group-composer-room'
import { botGroupPendingPostMessage } from './bot-group-pending-post'
import { useBotGroupComposerTransport } from './use-bot-group-composer-transport'
import { useBotTranscriptFollow } from './use-bot-transcript-follow'
import { NativeChatMentionNamesContext } from '../native-chat/native-chat-markdown-mentions'
import { botGroupRoomTimeline } from '../../../../shared/bots/bot-group-room-order'
import { NativeChatTranscriptColumn } from '../native-chat/NativeChatTranscriptColumn'
import { BOT_GROUP_TRANSCRIPT_COLUMN_CLASS } from '../native-chat/appearance/native-chat-appearance-style'
import { NativeChatTranscriptViewport } from '../native-chat/NativeChatTranscriptViewport'
import { NativeChatDock, NativeChatDockTranscript } from '../native-chat/pane/dock/NativeChatDock'
import { useNativeChatSurface } from '../native-chat/use-native-chat-surface'
import { NativeChatSurface, NativeChatSurfaceFindBar } from '../native-chat/NativeChatSurface'
import { useBotGroupLinkContextFor, type BotGroupRoomLinks } from './use-bot-group-room-links'
import { MessageRow } from '../native-chat/messages/rows/NativeChatMessageRow'
import { BotGroupSessionReader, useBotGroupSessions } from './BotGroupSessionReader'
import {
  roomMemberStops,
  roomComposer,
  type BotGroupRoomTools,
  type RoomRouting
} from './bot-group-room-tools'
import { useBotGroupReaders } from './use-bot-group-readers'
import { BotGroupMessageList, type BotGroupOwnerRow } from './BotGroupMessageList'
import { BotGroupStops, useRoomStop } from './BotGroupStops'
import { BotGroupTranscriptRows, useBotGroupTranscriptRows } from './bot-group-transcript-rows'
import { nativeChatFindQuery } from '../native-chat/viewport/find/native-chat-find-query'
import { BotGroupApprovalDock, type BotGroupAsyncQuestionProps } from './BotGroupApprovalDock'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '../native-chat/drafts/native-chat-draft-scope'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '../native-chat/drafts/native-chat-draft-views'
import { nativeChatUploadDeliveryNotice } from '../native-chat/session/structured/delivery/structured-agent-session-delivery-notices'
import type { NativeChatComposerHandle } from '../native-chat/composer/native-chat-composer-types'

const GroupComposer = memo(NativeChatComposer)
const EMPTY_MESSAGES: BotGroupMessage[] = []

export type { BotGroupRoomTools }

type RenderTools = (tools: BotGroupRoomTools) => React.ReactNode

function RoomToolsSlot({ render, ...tools }: BotGroupRoomTools & { render?: RenderTools }) {
  return render?.(tools)
}

export function BotGroupChat({
  roomId,
  hostId,
  tabId,
  isVisible,
  isFocusedGroup,
  followUps,
  recoverPost,
  routing,
  MessageList = BotGroupMessageList,
  AsyncQuestion,
  renderOwnerAction,
  renderRoomTools
}: {
  /** The room tab's entity: the group's id, or one of its threads'. */
  roomId: string
  hostId?: ExecutionHostId
  tabId: string
  isVisible: boolean
  isFocusedGroup: boolean
  followUps?: 'queue' | 'steer'
  routing?: RoomRouting
  recoverPost?: (messageId: string) => Promise<BotGroupMessage | undefined>
  MessageList?: React.ComponentType<
    React.ComponentProps<typeof BotGroupMessageList> & { roster: BotGroup; roomId: string }
  >
  AsyncQuestion?: React.ComponentType<BotGroupAsyncQuestionProps>
  renderOwnerAction?: React.ComponentProps<typeof BotGroupMessageList>['renderOwnerAction']
  renderRoomTools?: RenderTools
}): React.JSX.Element {
  const t = useTranslate()
  const groups = useBotGroups()
  const place = findBotGroupRoom(
    hostId ? groups.filter((g) => g.hostId === hostId) : groups,
    roomId
  )
  const { group: placeGroup, threadId } = place ?? {}
  // Thread rooms derive a `{ ...group, members }` view; memoize so `readers` stays stable while transcript data is loading.
  const found = useMemo(
    () => (placeGroup ? botGroupRoom(placeGroup, threadId) : undefined),
    [placeGroup, threadId]
  )
  const roomName = placeGroup ? botGroupRoomLabel(placeGroup, threadId) : undefined
  useEffect(() => {
    if (roomName) {
      useAppStore.getState().setTabLabel(tabId, roomName)
    }
  }, [tabId, roomName])
  const listedBots = useBots()
  const bots = useMemo(
    () => (hostId ? listedBots.filter((bot) => bot.hostId === hostId) : listedBots),
    [hostId, listedBots]
  )

  const { notices, setError } = useBotGroupRoomNotices(placeGroup)
  const { sessions, report } = useBotGroupSessions()
  const { data, apply, loadEarlier, refresh } = useBotGroupTranscript(
    placeGroup,
    threadId,
    isVisible,
    setError
  )
  const group = data?.group ?? found
  const activeRoom = isVisible && data ? found : undefined
  const dock = { sessions, threadId, activeRoom, AsyncQuestion }
  // A sent action cannot populate a null transcript. Wait for a page before enabling post recovery.
  const sendGroup = recoverPost ? data?.group : group
  const fileContexts = useBotGroupFileContexts(bots, group, tabId)
  const roomContext = (group && fileContexts.get(group.id)) ?? null
  useBotGroupRoomRead(group?.folderWorkspaceId, isVisible)
  const loaded = data?.messages ?? EMPTY_MESSAGES
  const replies = data?.replies
  const messages = useMemo(() => botGroupRoomTimeline(loaded, replies), [loaded, replies])
  const readers = useBotGroupReaders(group, bots, messages)
  const roomScope = `${BOT_GROUP_DRAFT_SCOPE_PREFIX}${roomId}`
  const { room, mentionNames, recipientId, localBots } = useBotGroupComposerRoom(
    roomScope,
    group,
    bots,
    (group) => apply({ kind: 'group', group: botGroupRoom(group, threadId) }),
    routing
  )
  const chosenId = group?.members.find((member) => member.botId === recipientId)?.sessionId
  const chosen = chosenId ? sessions.get(chosenId) : undefined
  const composerRef = useRef<NativeChatComposerHandle>(null)
  const working =
    group?.members.some(({ sessionId }) => {
      const session = sessions.get(sessionId)
      return session?.readCurrent && session.isWorking
    }) ?? false
  const [rows] = useState(() => new BotGroupTranscriptRows())
  // The timeline may detach a reply, leaving its original post without the turn identity.
  const ownerRows = useMemo(() => {
    const owners = new Map<string, BotGroupOwnerRow>()
    for (const post of loaded) {
      if (post.author.kind === 'owner') {
        owners.set(post.id, {
          post,
          row: {
            id: post.id,
            role: 'user',
            blocks: botGroupOwnerMessageBlocks(post),
            timestamp: post.createdAt,
            source: 'transcript',
            ...(post.automationRun ? { automationRun: post.automationRun } : {})
          }
        })
      }
    }
    return owners
  }, [loaded])
  const ownerRowList = useMemo(
    () => Array.from(ownerRows.values(), (owner) => owner.row),
    [ownerRows]
  )
  useBotGroupTranscriptRows(rows, 'room', ownerRowList)
  const follow = useBotTranscriptFollow({
    rows,
    itemCount: messages.reduce(
      (count, message) =>
        count +
        1 +
        message.turns.length +
        (message.remoteAsks?.filter((ask) => ask.reply).length ?? 0),
      0
    ),
    isWorking: working,
    isVisible,
    disableReaderAnchor: true
  })
  const roomLinkContext = roomContext?.fileLinkContext ?? null
  const linkContextFor = useBotGroupLinkContextFor(fileContexts, roomLinkContext)
  const surface = useNativeChatSurface({
    tabId,
    sessionId: roomScope,
    isVisible,
    isFocusedGroup,
    composerRef,
    transcriptRef: follow.transcriptRef,
    fileLinkContext: roomLinkContext,
    composerReady: Boolean(sendGroup),
    conversationShown: messages.length > 0,
    menu: {
      showTerminalPaneActions: false,
      fileLinkContext: linkContextFor
    },
    sessionHistory: 'workspace'
  })
  const { onLinkClick } = surface
  const roomLinks = useMemo<BotGroupRoomLinks>(
    () => ({ onLinkClick, request: surface.requestLinkActions, rootRef: surface.rootRef }),
    [onLinkClick, surface.requestLinkActions, surface.rootRef]
  )
  const { stop, stopAll } = useRoomStop(group, threadId, refresh)
  const reply = useCallback(
    (botId: string) => {
      if (!group) {
        return
      }
      writeNativeChatDraftCache(
        roomScope,
        botGroupReplyDraft(botId, readNativeChatDraftCache(roomScope), group, bots)
      )
      composerRef.current?.focus()
    },
    [roomScope, group, bots]
  )

  const { jumpToLatest, scrollMessageToTop } = follow
  const onSent = useCallback(
    (message: BotGroupMessage) => {
      apply({ kind: 'sent', message })
      jumpToLatest()
    },
    [apply, jumpToLatest]
  )
  const { transport, pendingPost, retryPendingPost, discardPendingPost, draft } =
    useBotGroupComposerTransport({
      roomId,
      threadId,
      followUps,
      recoverPost,
      routing,
      room: { messages, sessions },
      group: sendGroup,
      bots: localBots,
      chosen,
      onSent,
      onError: setError,
      onSubmitted: jumpToLatest
    })
  const { composer, queue } = roomComposer(transport, chosen, draft, !!renderRoomTools, followUps)
  const pendingRow = pendingPost && !ownerRows.has(pendingPost.id) ? pendingPost : null
  const stops =
    data && group && !pendingPost && (threadId ?? group.id) === roomId
      ? roomMemberStops(group, threadId, loaded, sessions, localBots)
      : []
  return (
    <NativeChatPaneFileDropSurface className="relative flex h-full min-h-0 min-w-0 w-full">
      <NativeChatSurface surface={surface} working={working} data-bot-group={group?.id}>
        <RoomToolsSlot
          render={renderRoomTools}
          stop={stop}
          stops={stops}
          composerRef={composerRef}
          recipientSessionId={chosenId}
          blocked={Boolean(transport.sendBlockedReason) || Boolean(transport.sessionPending)}
          messages={messages}
          sessions={sessions}
          files={fileContexts}
          reply={reply}
          recipientId={recipientId}
          loading={!data}
          sending={pendingPost !== null}
          refresh={refresh}
        />
        {!renderRoomTools && (
          <BotGroupStops stops={stops} stop={stop} bots={localBots} queue={queue} />
        )}
        {group
          ? readers.map((turn) => (
              <BotGroupSessionReader
                key={turn.sessionId}
                target={botTarget(group)}
                turn={turn}
                visible={isVisible}
                report={report}
              />
            ))
          : null}
        <NativeChatDockTranscript>
          <NativeChatMentionNamesContext.Provider value={mentionNames}>
            <NativeChatTranscriptViewport
              scrollRef={follow.scrollRef}
              scrollerProps={follow.scrollerProps}
              toolRunScroll={follow.toolRunScroll}
              forwardedGesture={follow.forwardedGesture}
              showJump={follow.showJump}
              onJump={follow.jumpToLatest}
              memoryKey={`bot-group:${roomId}`}
              overlays={<NativeChatSurfaceFindBar surface={surface} isVisible={isVisible} />}
            >
              <BotGroupTranscriptOwner
                context={roomContext}
                sessionId={null}
                tabId={tabId}
                isVisible={isVisible}
              >
                <NativeChatTranscriptColumn
                  ref={follow.contentRef}
                  className={BOT_GROUP_TRANSCRIPT_COLUMN_CLASS}
                >
                  {data?.hasEarlier ? (
                    <Button variant="ghost" size="sm" onClick={loadEarlier}>
                      {t('bots.groups.loadEarlierMessages', 'Load earlier messages')}
                    </Button>
                  ) : null}
                  {!data ? (
                    <p className="text-sm text-chat-foreground-faint">
                      {t('bots.groups.loadingGroup', 'Loading group…')}
                    </p>
                  ) : messages.length === 0 && !pendingRow ? (
                    <div className="py-12 text-center">
                      <h2 className="text-sm font-medium text-chat-foreground">{group?.name}</h2>
                      <p className="mt-2 text-sm text-chat-foreground-faint">
                        {t(
                          'bots.groups.startAConversationWithThisGroupMentionBots',
                          'Start a conversation with this group. Mention bots with @Name or @everyone.'
                        )}
                      </p>
                    </div>
                  ) : (
                    <MessageList
                      roster={data.group}
                      roomId={roomId}
                      messages={messages}
                      hostId={data.group.hostId}
                      groupId={data.group.id}
                      threadId={threadId}
                      tabId={tabId}
                      isVisible={isVisible}
                      findActive={
                        surface.find.isOpen && nativeChatFindQuery(surface.find.query).length > 0
                      }
                      scrollRef={follow.scrollRef}
                      programmaticScrollMarks={follow.programmaticScrollMarks}
                      readerAtEnd={follow.readerAtEnd}
                      leaveEnd={follow.leaveEnd}
                      ownerRows={ownerRows}
                      sourcePosts={loaded}
                      renderOwnerAction={renderOwnerAction}
                      roomContext={roomContext}
                      fileContexts={fileContexts}
                      roomLinks={roomLinks}
                      roomRows={rows}
                      sessions={sessions}
                      onReply={reply}
                      scrollMessageToTop={scrollMessageToTop}
                    />
                  )}
                  {data && pendingRow ? (
                    <MessageRow
                      message={botGroupPendingPostMessage(pendingRow)}
                      expandSignal={false}
                      structuredAttachments
                      runtimeContext={roomContext?.runtimeContext ?? null}
                      onScrollMessageToTop={scrollMessageToTop}
                      deliveryNotice={
                        nativeChatUploadDeliveryNotice({
                          uploadState: pendingRow.upload,
                          stalled: pendingRow.stalled,
                          onRetry: retryPendingPost,
                          onDismiss: discardPendingPost
                        }) ?? { sending: true }
                      }
                    />
                  ) : null}
                </NativeChatTranscriptColumn>
              </BotGroupTranscriptOwner>
            </NativeChatTranscriptViewport>
          </NativeChatMentionNamesContext.Provider>
        </NativeChatDockTranscript>
        <NativeChatDock active={isVisible}>
          {group ? <BotGroupApprovalDock group={group} {...dock} /> : null}
          <GroupComposer
            ref={composerRef}
            terminalTabId={tabId}
            paneKey={roomScope}
            draftScopeKey={roomScope}
            targetPtyId={null}
            agent={readers.find((reader) => reader.sessionId === chosenId)?.agent ?? 'claude'}
            structuredTransport={composer}
            room={room}
            isWorking={working}
            canSend={Boolean(sendGroup)}
            onStop={stopAll}
            notices={notices}
          />
        </NativeChatDock>
      </NativeChatSurface>
    </NativeChatPaneFileDropSurface>
  )
}
