import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef
} from 'react'
import { elementScroll, type Range } from '@tanstack/react-virtual'
import {
  rangeWithActiveIndex,
  useWindowedVirtualizer
} from '@/lib/list-interaction/use-windowed-command-virtualizer'
import type { ProgrammaticScrollMarks } from '@/lib/list-interaction/virtualized-scrolling/programmatic-scroll-marks'
import type { BotGroup, BotGroupMessage } from '../../../../shared/bots/bot-group'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { MessageRow, type UserTextDetails } from '../native-chat/messages/rows/NativeChatMessageRow'
import { measureNativeChatRowElement } from '../native-chat/viewport/virtualization/use-native-chat-kept-row-sizes'
import { useNativeChatRowMeasure } from '../native-chat/viewport/virtualization/use-native-chat-row-measure'
import { useNativeChatScrollMargin } from '../native-chat/viewport/virtualization/use-native-chat-scroll-margin'
import { useNativeChatViewMemory } from '../native-chat/pane/ownership/native-chat-view-memory'
import type { BotGroupRoomLinks } from './use-bot-group-room-links'
import type { useBotGroupFileContexts } from './BotGroupTranscriptOwner'
import type { BotGroupSession } from './BotGroupSessionReader'
import type { BotGroupTranscriptRows } from './bot-group-transcript-rows'
import { BotGroupPeerRequestLine } from './BotGroupPeerRequestLine'
import { BotGroupTurn } from './BotGroupTurn'
import { BotGroupRemoteAsk } from './BotGroupRemoteAsk'

const BOT_GROUP_WINDOW_OVERSCAN = 6
export const BotGroupOwnerTextContext = createContext<UserTextDetails | undefined>(undefined)
export type BotGroupOwnerRow = { post: BotGroupMessage; row: NativeChatMessage }

type TimelineMessage = BotGroupMessage & { detached?: true }
type BotGroupReadingAnchor =
  | { atEnd: true }
  | { atEnd: false; messageId: string; offsetInRow: number }
type BotGroupFileContexts = ReturnType<typeof useBotGroupFileContexts>
type BotGroupFileContext = BotGroupFileContexts extends ReadonlyMap<string, infer V> ? V : never

export function BotGroupMessageList({
  messages,
  hostId,
  groupId,
  threadId,
  tabId,
  isVisible,
  findActive,
  revealIndex = -1,
  scrollRef,
  programmaticScrollMarks,
  readerAtEnd,
  leaveEnd,
  ownerRows,
  sourcePosts,
  renderOwnerAction,
  roomContext,
  fileContexts,
  roomLinks,
  roomRows,
  sessions,
  onReply,
  scrollMessageToTop
}: {
  messages: readonly TimelineMessage[]
  hostId: BotGroup['hostId']
  groupId: string
  threadId: string | undefined
  tabId: string
  isVisible: boolean
  findActive: boolean
  revealIndex?: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  programmaticScrollMarks: ProgrammaticScrollMarks
  readerAtEnd: () => boolean
  leaveEnd: () => void
  ownerRows: ReadonlyMap<string, BotGroupOwnerRow>
  sourcePosts?: readonly BotGroupMessage[]
  renderOwnerAction?: (post: BotGroupMessage, handoff?: BotGroupMessage) => React.ReactNode
  roomContext: BotGroupFileContext | null
  fileContexts: ReadonlyMap<string, BotGroupFileContext>
  roomLinks: BotGroupRoomLinks
  roomRows: BotGroupTranscriptRows
  sessions: ReadonlyMap<string, BotGroupSession>
  onReply: (botId: string) => void
  scrollMessageToTop: (row: HTMLElement, edge?: 'start' | 'end', inset?: number) => void
}): React.JSX.Element {
  const withActions = !!renderOwnerAction
  const handoffs = useMemo(() => {
    if (!withActions) {
      return undefined
    }
    const peers = new Map<string, BotGroupMessage | null>()
    for (const post of sourcePosts ?? []) {
      if (post.author.kind === 'bot' && post.rootRequestId && post.turns.length === 1) {
        const id = post.turns[0].operationId
        peers.set(id, peers.has(id) ? null : post)
      }
    }
    return peers
  }, [sourcePosts, withActions])
  const ownerTextDetails = useContext(BotGroupOwnerTextContext)
  const virtualizerScrollOffset = useRef<(() => number | null | undefined) | null>(null)
  const { scrollMargin, sizerRef } = useNativeChatScrollMargin({
    scrollRef,
    isVisible,
    programmaticScrollMarks,
    scrollOffset: virtualizerScrollOffset
  })
  const getItemKey = useCallback((index: number) => messages[index]?.id ?? index, [messages])
  const estimateSize = useCallback(
    (index: number) => {
      const message = messages[index]
      if (!message) {
        return 140
      }
      return 120 + message.turns.length * 180 + (message.remoteAsks?.length ?? 0) * 80
    },
    [messages]
  )
  // Unfold all loaded rows only while DOM Find-in-chat has an active query.
  const rangeExtractor = useCallback(
    (range: Range) =>
      findActive
        ? Array.from({ length: range.count }, (_, index) => index)
        : rangeWithActiveIndex(range, revealIndex),
    [findActive, revealIndex]
  )
  const restoredAnchorKeyRef = useRef<string | null>(null)
  const { virtualizer, virtualItems, totalSize } = useWindowedVirtualizer(
    {
      count: messages.length,
      getScrollElement: () => scrollRef.current,
      estimateSize,
      getItemKey,
      measureElement: measureNativeChatRowElement,
      rangeExtractor,
      overscan: BOT_GROUP_WINDOW_OVERSCAN,
      gap: 0,
      scrollMargin,
      useCachedMeasurements: !isVisible,
      anchorTo: 'end',
      followOnAppend: false,
      scrollEndThreshold: -1,
      scrollToFn: (offset, options, instance) => {
        const element = instance.scrollElement
        const previous = element?.scrollTop
        elementScroll(offset, options, instance)
        const landing = element?.scrollTop
        if (element && previous !== undefined && landing !== undefined && landing !== previous) {
          programmaticScrollMarks.mark(landing)
        }
      }
    },
    (item, _delta, instance) => {
      // Do not shift scrollTop when the restored anchor row first measures above the fold.
      if (
        restoredAnchorKeyRef.current !== null &&
        String(item.key) === restoredAnchorKeyRef.current
      ) {
        restoredAnchorKeyRef.current = null
        return false
      }
      const offset = instance.scrollOffset ?? 0
      const firstMeasure = !instance.itemSizeCache.has(item.key)
      return firstMeasure
        ? item.start < offset
        : item.end <= offset && instance.scrollDirection !== 'backward'
    }
  )
  useLayoutEffect(() => {
    virtualizerScrollOffset.current = () => virtualizer.scrollOffset
  }, [virtualizer])

  // Anchor reading position by message id + row offset so remounting with estimated row heights lands on the exact row.
  const readingAnchorMemory = useNativeChatViewMemory<BotGroupReadingAnchor>(
    'bot-group-reading-anchor'
  )
  const restoredAnchorRef = useRef(false)
  const latestAnchorRef = useRef<BotGroupReadingAnchor>({ atEnd: true })
  const latestMessagesRef = useRef(messages)
  const latestVirtualizerRef = useRef(virtualizer)
  useLayoutEffect(() => {
    latestMessagesRef.current = messages
    latestVirtualizerRef.current = virtualizer
  }, [messages, virtualizer])

  // Track the current row anchor on scroll in a ref (zero view-memory writes during scroll) so
  // unmount cleanup never depends on ancestor scrollRef.current still being attached in React 19.
  useEffect(() => {
    const element = scrollRef.current
    if (!element || !isVisible) {
      return
    }
    const capture = (): void => {
      if (readerAtEnd()) {
        latestAnchorRef.current = { atEnd: true }
        return
      }
      const scrollTop = element.scrollTop
      const anchor = latestVirtualizerRef.current.getVirtualItemForOffset(scrollTop)
      const message = anchor ? latestMessagesRef.current[anchor.index] : undefined
      latestAnchorRef.current =
        anchor && message
          ? {
              atEnd: false,
              messageId: message.id,
              offsetInRow: Math.max(0, scrollTop - anchor.start)
            }
          : { atEnd: true }
    }
    element.addEventListener('scroll', capture, { passive: true })
    return () => {
      element.removeEventListener('scroll', capture)
    }
  }, [isVisible, readerAtEnd, scrollRef])

  // Restore only once the virtualizer itself has attached its scrollElement (after commit 2's
  // layout effect); before attachment getOffsetForIndex returns [0, 'start'].
  const attachedScrollElement = virtualizer.scrollElement
  useEffect(() => {
    if (restoredAnchorRef.current || !isVisible || messages.length === 0) {
      return
    }
    // Consume the old anchor before attachment, even if the requested row mounts later.
    if (revealIndex >= 0 && revealIndex < messages.length) {
      restoredAnchorRef.current = true
      return
    }
    const element = scrollRef.current
    if (!attachedScrollElement || !element) {
      return
    }
    restoredAnchorRef.current = true
    const saved = readingAnchorMemory.saved
    if (!saved || saved.atEnd) {
      return
    }
    const index = messages.findIndex((message) => message.id === saved.messageId)
    if (index === -1) {
      return
    }
    const offset = virtualizer.getOffsetForIndex(index, 'start')
    if (!offset) {
      return
    }
    leaveEnd()
    restoredAnchorKeyRef.current = saved.messageId
    const target = Math.max(0, offset[0] + saved.offsetInRow)
    element.scrollTop = target
    programmaticScrollMarks.mark(element.scrollTop)
    latestAnchorRef.current = saved
  }, [
    attachedScrollElement,
    isVisible,
    leaveEnd,
    messages,
    programmaticScrollMarks,
    readingAnchorMemory.saved,
    revealIndex,
    scrollMargin,
    scrollRef,
    virtualizer
  ])

  useEffect(
    () => () => {
      readingAnchorMemory.write(latestAnchorRef.current)
    },
    [readingAnchorMemory]
  )
  const measureRow = useNativeChatRowMeasure(virtualizer, isVisible)

  return (
    <div ref={sizerRef} data-bot-group-window className="relative w-full">
      {virtualItems.map((item, position) => {
        const message = messages[item.index]
        if (!message) {
          return null
        }
        const previousEnd = virtualItems[position - 1]?.end ?? scrollMargin
        const owner =
          !message.detached && message.author.kind === 'owner' && ownerRows.get(message.id)
        // The timeline can move an answer away from its request. Recover its original
        // sequence and root using the turn, never the row it now follows.
        const turn =
          message.author.kind === 'bot' && message.turns.length === 1 ? message.turns[0] : undefined
        const peer = turn && handoffs?.get(turn.operationId)
        const rootPost = peer?.rootRequestId ? ownerRows.get(peer.rootRequestId)?.post : undefined
        return (
          <Fragment key={item.key}>
            <div aria-hidden style={{ height: Math.max(0, item.start - previousEnd) }} />
            <div data-index={item.index} ref={measureRow} className="w-full">
              <div
                className={
                  item.index < messages.length - 1
                    ? 'space-y-5 pb-6 empty:hidden'
                    : 'space-y-5 empty:hidden'
                }
              >
                {message.detached ? null : owner ? (
                  <MessageRow
                    message={owner.row}
                    expandSignal={false}
                    structuredAttachments
                    userTextDetails={
                      findActive || message.automationRun ? undefined : ownerTextDetails
                    }
                    runtimeContext={roomContext?.runtimeContext ?? null}
                    onScrollMessageToTop={scrollMessageToTop}
                  />
                ) : message.fromItems && message.turns.length === 1 ? null : (
                  <BotGroupPeerRequestLine message={message} />
                )}
                {owner && !owner.post.automationRun && renderOwnerAction?.(owner.post)}
                {message.turns.map((turn) => (
                  <BotGroupTurn
                    key={turn.operationId}
                    hostId={hostId}
                    groupId={groupId}
                    threadId={threadId}
                    turn={turn}
                    line={message.fromItems && message.turns.length === 1 ? message : undefined}
                    detached={message.detached}
                    tabId={tabId}
                    isVisible={isVisible}
                    files={fileContexts.get(turn.botId) ?? null}
                    roomLinks={roomLinks}
                    roomRows={roomRows}
                    session={sessions.get(turn.sessionId)}
                    onReply={onReply}
                    scrollMessageToTop={scrollMessageToTop}
                  />
                ))}
                {rootPost &&
                  peer &&
                  turn &&
                  !rootPost.automationRun &&
                  message.groupId === peer.groupId &&
                  message.threadId === peer.threadId &&
                  (message.detached || message.id === peer.id) &&
                  !peer.turns[0].revoked &&
                  peer.turns[0].botId === turn.botId &&
                  peer.turns[0].sessionId === turn.sessionId &&
                  renderOwnerAction?.(rootPost, { ...peer, turns: [turn] })}
                {message.remoteAsks?.map((ask) => (
                  <BotGroupRemoteAsk key={ask.requestId} ask={ask} />
                ))}
              </div>
            </div>
          </Fragment>
        )
      })}
      <div
        aria-hidden
        style={{
          height: Math.max(
            0,
            totalSize - ((virtualItems.at(-1)?.end ?? scrollMargin) - scrollMargin)
          )
        }}
      />
    </div>
  )
}
