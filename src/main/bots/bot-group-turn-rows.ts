import type { AgentJournalRenderItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import { quietBotResultText } from '../../shared/bot-quiet-result'
import {
  botGroupCompletedText,
  isBotGroupMemberSession,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../shared/bots/bot-group'
import { botGroupTurnEndFields } from '../../shared/bots/bot-group-turn-end'
import type { BotGroupTranscript } from '../../shared/bots/bot-group-transcript'
import { ellipsizeCodeUnits } from '../../shared/text/surrogate-safe-text-slice'
import { botGroupRoomTakesOver } from './bot-group-follow-up-delivery'
import { botChatReads } from './bot-chat-reads'
import { readGroupContinuation } from './bot-group-continuation'
import type { BotGroupRuntime } from './bot-group-runtime'

const BOT_GROUP_PAGE_REPLY_LIMIT = 4_000

/** Keep archived journals behind turnRows while preserving old records' reply and end summaries. */
function presentBotGroupPageTurn({ frozenItems, ...turn }: BotGroupTurn): BotGroupTurn {
  const lifecycle = frozenItems?.find((item) => item.body.kind === 'turn')?.body
  if (frozenItems && lifecycle?.kind === 'turn' && lifecycle.state !== 'running') {
    const end = botGroupTurnEndFields(lifecycle)
    if (turn.reply === undefined) {
      turn.reply = botGroupCompletedText(frozenItems)
    }
    if (turn.outcome === undefined && end.outcome !== undefined) {
      turn.outcome = end.outcome
    }
    if (turn.durationMs === undefined && end.durationMs !== undefined) {
      turn.durationMs = end.durationMs
    }
  }
  if (typeof turn.reply !== 'string') {
    return turn
  }
  const visible = quietBotResultText(turn.reply)
  const next = visible ? ellipsizeCodeUnits(visible, BOT_GROUP_PAGE_REPLY_LIMIT) : null
  return next === turn.reply ? turn : { ...turn, reply: next }
}

/** Strip internal flags and archived journals, and bound turn reply previews for a room page. */
export function presentBotGroupPageMessage({
  mailFollowUp: _mailFollowUp,
  ...message
}: BotGroupMessage): BotGroupMessage {
  return { ...message, turns: message.turns.map(presentBotGroupPageTurn) }
}

// A missing or unavailable continuation must not hide the original journal or block a room read.
function continuation(
  groups: BotGroupRuntime,
  message: BotGroupMessage,
  turn: BotGroupTurn,
  signal?: AbortSignal
) {
  return readGroupContinuation(groups, message, turn, signal).catch(() => {
    signal?.throwIfAborted()
    return undefined
  })
}

/** At most one bounded check per unfinished seat. Read-only even on pre-recovery rooms. */
export async function readGroupPageContinuations(
  groups: BotGroupRuntime,
  page: BotGroupTranscript,
  signal?: AbortSignal
) {
  const latest = new Map<string, { message: BotGroupMessage; turn: BotGroupTurn }>()
  for (const message of page.messages) {
    for (const turn of message.turns) {
      latest.set(turn.sessionId, { message, turn })
    }
  }
  const updates = new Map<BotGroupTurn, BotGroupTurn>()
  await Promise.all(
    [...latest.values()].map(async ({ message, turn }) => {
      const recovered = await continuation(groups, message, turn, signal)
      if (recovered) {
        updates.set(turn, presentBotGroupPageTurn(recovered))
      }
    })
  )
  if (!updates.size) {
    return page
  }
  const messages = page.messages.map((message) => ({
    ...message,
    turns: message.turns.map((t) => updates.get(t) ?? t)
  }))
  return { ...page, messages }
}

/** One turn's journal rows, resolved through the room's stored operation rather than a client sessionId. */
export async function readBotGroupTurnRows(
  groups: BotGroupRuntime,
  groupId: string,
  operationId: string,
  threadId?: string,
  signal?: AbortSignal
): Promise<AgentJournalRenderItem[]> {
  signal?.throwIfAborted()
  groups.store.room(groupId, threadId)
  const message = groups.store.operationMessage(operationId)
  if (!message || message.groupId !== groupId || message.threadId !== threadId) {
    return []
  }
  const turn = message.turns.find((candidate) => candidate.operationId === operationId)
  if (!turn) {
    return []
  }
  if (turn.frozenItems) {
    return turn.frozenItems
  }
  if (!isBotGroupMemberSession(turn.sessionId)) {
    return []
  }
  const resumed = turn.resumedBy ?? (await continuation(groups, message, turn, signal))?.resumedBy
  const target = resumed ?? operationId
  const items = await botChatReads(groups.runtime).turnItems(
    turn.sessionId,
    [{ operationId: target, workerDispatchIds: turn.workerDispatchIds }],
    signal,
    botGroupRoomTakesOver(groups, message)
  )
  return items.get(target)?.items ?? []
}
