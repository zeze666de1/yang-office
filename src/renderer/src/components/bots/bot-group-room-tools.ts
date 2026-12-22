import type { NativeChatComposerHandle } from '../native-chat/composer/native-chat-composer-types'
import type { NativeChatStructuredComposerTransport } from '../native-chat/composer/submit/native-chat-structured-composer-transport'
import type { BotGroup, BotGroupMessage } from '../../../../shared/bots/bot-group'
import type { Bot } from '../../../../shared/bot-types'
import { botGroupQuotedReplyDraft } from '../../../../shared/bots/bot-group-mentions'
import type { BotGroupSession } from './BotGroupSessionReader'
import type { useBotGroupFileContexts } from './BotGroupTranscriptOwner'

export const NO_ROOM_OPTIONS: NativeChatStructuredComposerTransport['optionsSurface'] = {
  getSnapshot: () => [],
  subscribe: () => () => {},
  setOption: async () => ({ snapshot: [] }),
  invokeAction: async () => ({ snapshot: [] })
}

export type BotGroupRoomTools = {
  stop: (botId: string) => void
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
  const blocked = chosen.isWorking && chosen.steerInterrupts && followUps === 'steer'
  return {
    ...transport,
    sessionCommands,
    refreshCommands,
    setCommandsMenuOpen,
    commandsChecking,
    ...(blocked && !transport.sendBlockedReason
      ? { sendBlockedReason: '当前引擎不能同轮接话，请改为排队或先停止。' }
      : {})
  }
}
