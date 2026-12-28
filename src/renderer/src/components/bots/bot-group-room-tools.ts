import type { NativeChatComposerHandle } from '../native-chat/composer/native-chat-composer-types'
import type { NativeChatStructuredComposerTransport } from '../native-chat/composer/submit/native-chat-structured-composer-transport'
import type { BotGroup, BotGroupMessage } from '../../../../shared/bots/bot-group'
import type { Bot } from '../../../../shared/bot-types'
import { botGroupQuotedReplyDraft } from '../../../../shared/bots/bot-group-mentions'
import type { BotGroupSession } from './BotGroupSessionReader'
import type { useBotGroupFollowUps } from './use-bot-group-follow-ups'
import type { useBotGroupFileContexts } from './BotGroupTranscriptOwner'

export const NO_ROOM_OPTIONS: NativeChatStructuredComposerTransport['optionsSurface'] = {
  getSnapshot: () => [],
  subscribe: () => () => {},
  setOption: async () => ({ snapshot: [] }),
  invokeAction: async () => ({ snapshot: [] })
}

export type MemberStop = {
  botId: string
  expectedMember: { sessionId: string; throughSequence: number }
}

function uniqueRoomMember(group: BotGroup, botId: string, sessionId: string) {
  return group.members.filter((m) => m.botId === botId || m.sessionId === sessionId).length === 1
}

// A retained transcript can still belong to the previous topic. The same bot in two
// topics has different sessions, even when neither transcript contains a post yet.
export function roomQuestionSeats(group: BotGroup, activeRoom: BotGroup | undefined) {
  if (!activeRoom || activeRoom.hostId !== group.hostId || activeRoom.id !== group.id) {
    return []
  }
  return group.members.filter(
    ({ botId, sessionId }) =>
      uniqueRoomMember(group, botId, sessionId) &&
      uniqueRoomMember(activeRoom, botId, sessionId) &&
      activeRoom.members.some((m) => m.botId === botId && m.sessionId === sessionId)
  )
}

// A Stop acts on a member's whole queue in this room. Never derive its target from a transcript card.
export function roomMemberStops(
  group: BotGroup,
  threadId: string | undefined,
  messages: readonly BotGroupMessage[],
  sessions: ReadonlyMap<string, BotGroupSession>,
  bots: readonly Bot[]
): MemberStop[] {
  let throughSequence = 0
  for (const message of messages) {
    if (message.groupId !== group.id || message.threadId !== threadId) {
      return []
    }
    throughSequence = Math.max(throughSequence, message.sequence)
  }
  if (!throughSequence) {
    return []
  }
  return group.members.flatMap(({ botId, sessionId }) => {
    const session = sessions.get(sessionId)
    if (
      !session?.readCurrent ||
      (!session.isWorking &&
        !session.prompts.length &&
        !session.queuedMessages.cards.some((card) => card.state === 'waiting')) ||
      !bots.some((bot) => bot.id === botId && bot.hostId === group.hostId) ||
      !uniqueRoomMember(group, botId, sessionId)
    ) {
      return []
    }
    return [{ botId, expectedMember: { sessionId, throughSequence } }]
  })
}

export type BotGroupRoomTools = {
  stops: readonly MemberStop[]
  stop: (target: MemberStop) => void
  composerRef: React.RefObject<NativeChatComposerHandle | null>
  recipientSessionId: string | undefined
  blocked: boolean
  messages: readonly BotGroupMessage[]
  sessions: ReadonlyMap<string, BotGroupSession>
  files: ReturnType<typeof useBotGroupFileContexts>
  reply: (botId: string) => void
  recipientId: string | null
  loading: boolean
  sending: boolean
  refresh: () => void
}

export type RoomRouting = {
  leadId?: string
  aliases?: ReadonlyMap<string, string>
  /** Canonical names for native mentions, or null if the draft cannot be addressed safely. */
  normalize?: (group: BotGroup, draft: string) => string | null
  prepare: (
    group: BotGroup,
    text: string,
    room?: {
      messages: readonly BotGroupMessage[]
      sessions: ReadonlyMap<string, Pick<BotGroupSession, 'isWorking'>>
    }
  ) => Promise<string>
}

/** Explicit mentions outrank a quote, including when a room recognizes local aliases. */
export function addressedGroupDraft(
  group: BotGroup,
  bots: readonly Pick<Bot, 'id' | 'name'>[],
  draft: string,
  replyBotId?: string,
  routing?: RoomRouting
) {
  const text = routing?.normalize ? routing.normalize(group, draft) : draft
  if (text === null || !replyBotId) {
    return text
  }
  const sent = botGroupQuotedReplyDraft(replyBotId, text, group, bots)
  // A prefixed quote must still have the same meaning when the transport submits it.
  return sent !== null &&
    sent !== text &&
    routing?.normalize &&
    routing.normalize(group, sent) !== sent
    ? null
    : sent
}

export function groupPost(
  group: BotGroup,
  threadId: string | undefined,
  messageId: string,
  text: string,
  images: readonly string[],
  followUps?: 'queue' | 'steer'
) {
  return {
    groupId: group.id,
    threadId,
    revision: group.revision,
    messageId,
    followUps,
    text,
    ...(images.length ? { images } : {})
  }
}

function roomQueueNotice(chosen: BotGroupSession | undefined) {
  return chosen?.isWorking && chosen.steerInterrupts
    ? '当前引擎不能同轮接话，请改为排队或先停止。'
    : undefined
}

// The workbench has its own stop row. Reuse the original room's one-send draft choice.
export function roomComposer(
  transport: NativeChatStructuredComposerTransport,
  chosen: BotGroupSession | undefined,
  draft: ReturnType<typeof useBotGroupFollowUps>,
  office: boolean,
  followUps?: 'queue' | 'steer'
) {
  if (office) {
    return { composer: roomSkillCatalog(transport, chosen, followUps) }
  }
  const reason = roomQueueNotice(chosen)
  if (!reason || transport.sendBlockedReason || transport.sessionPending) {
    return { composer: transport }
  }
  const selected = (followUps ?? draft.mode) === 'queue'
  return {
    queue: { reason, selected, toggle: () => draft.setMode(selected ? 'steer' : 'queue') },
    composer: selected ? transport : { ...transport, sendBlockedReason: reason }
  }
}

// Show the addressed session's skill names. The room keeps its own message and attachment transport.
export function roomSkillCatalog(
  transport: NativeChatStructuredComposerTransport,
  chosen: BotGroupSession | undefined,
  followUps?: 'queue' | 'steer'
) {
  if (!chosen) {
    return transport
  }
  const { sessionCommands, refreshCommands, setCommandsMenuOpen, commandsChecking } = chosen
  const reason = followUps === 'steer' && roomQueueNotice(chosen)
  return {
    ...transport,
    sessionCommands,
    refreshCommands,
    setCommandsMenuOpen,
    commandsChecking,
    ...(reason && !transport.sendBlockedReason ? { sendBlockedReason: reason } : {})
  }
}
