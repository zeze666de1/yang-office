import { agentSessionFailureSentence } from '../../shared/agent-session/failures/agent-session-failure-words'
import { isRootAgentJournalItem } from '../../shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalSnapshot } from '../../shared/agent-session/journal/agent-session-journal-types'
import { classifyDispatchRejection } from '../../shared/agent-session/requests/structured-agent-session-dispatch-rejection'
import { formatAgentTypeLabel } from '../../shared/agent-status/presentation/agent-type-label'
import { isQuietBotResult } from '../../shared/bot-quiet-result'
import {
  botGroupCompletedReply,
  botGroupLatestOperation,
  botGroupOrcaContinue,
  botGroupSendOperation,
  botGroupTurnEndFields,
  botGroupTurnHasSavedEnd,
  botGroupTurnItems,
  botGroupTurnOperation,
  isBotGroupMemberSession,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../shared/bots/bot-group'
import { isBotGroupPersonPost } from '../../shared/bots/bot-group-turn-takeovers'
import { requireStructuredHost } from './bot-structured-host'
import { botGroupRoomTakesOver } from './bot-group-follow-up-delivery'
import type { BotGroupRuntime } from './bot-group-runtime'
import { groupOperationTurn, isGroupTurnStopped } from './bot-group-stopped-turn'

export function automaticSend(snapshot: Pick<AgentJournalSnapshot, 'submissions'>, id: string) {
  const send = snapshot.submissions.findLast((s) => s.clientMessageId === id)
  return send?.dispatchState === 'accepted' && botGroupOrcaContinue(send)
}

export function canResumeGroupPost(
  groups: BotGroupRuntime,
  message: BotGroupMessage,
  turn: BotGroupTurn
) {
  if (
    !isBotGroupMemberSession(turn.sessionId) ||
    !isBotGroupPersonPost(message) ||
    turn.revoked ||
    turn.error !== undefined ||
    turn.frozenItems ||
    turn.continuedBy ||
    turn.openerKeepsTurn ||
    turn.answer ||
    turn.reply ||
    (turn.outcome && turn.outcome !== 'interruption')
  ) {
    return false
  }
  const room = groups.store.room(message.groupId, message.threadId)
  return (
    room.members.some((m) => m.sessionId === turn.sessionId && m.botId === turn.botId) &&
    !isGroupTurnStopped(groups, message, turn)
  )
}

function currentSource(groups: BotGroupRuntime, message: BotGroupMessage, turn: BotGroupTurn) {
  const found = groupOperationTurn(groups, turn.sessionId, turn.operationId)
  if (
    found &&
    found.message.id === message.id &&
    found.message.groupId === message.groupId &&
    found.message.threadId === message.threadId &&
    found.turn.botId === turn.botId &&
    canResumeGroupPost(groups, found.message, found.turn)
  ) {
    return found.turn
  }
  return undefined
}

/** Read a missing end from an older host without replaying its handoffs or changing history.
 * Only the most recent root turn in this seat can qualify. Missing ancestry fails closed. */
export async function readGroupContinuation(
  groups: BotGroupRuntime,
  message: BotGroupMessage,
  turn: BotGroupTurn,
  signal?: AbortSignal
): Promise<BotGroupTurn | undefined> {
  signal?.throwIfAborted()
  if (!canResumeGroupPost(groups, message, turn)) {
    return
  }
  const host = await requireStructuredHost(groups.runtime)
  const reads = await host.journalReads(turn.sessionId)
  const { snapshot } = await reads.operationWindow(
    { latestTurns: 8, turnShape: true, withoutToolOutput: true },
    { signal }
  )
  signal?.throwIfAborted()
  if (snapshot.sessionId !== turn.sessionId) {
    return
  }
  // A failed start can return a direct send to its card without ever opening a turn.
  const send = snapshot.submissions.findLast((s) => botGroupSendOperation(s) === turn.operationId)
  const failure =
    send?.dispatchState === 'rejected' && send.queuedMessageId === undefined && !send.answeredInTurn
      ? classifyDispatchRejection(send)
      : undefined
  if (
    failure?.category === 'startFailed' &&
    failure.kind &&
    !botGroupTurnHasSavedEnd(turn) &&
    !turn.resumedBy
  ) {
    const queue = await reads.queue(
      { kind: 'get', messageId: turn.operationId, facts: { reopenFloor: null } },
      { signal }
    )
    signal?.throwIfAborted()
    const card = queue.kind === 'get' ? queue.card : null
    const source = currentSource(groups, message, turn)
    if (
      card?.state === 'returned' &&
      card.messageId === turn.operationId &&
      card.consumedAs === null &&
      card.returnedRejection?.kind === failure.kind &&
      source &&
      !botGroupTurnHasSavedEnd(source) &&
      !source.resumedBy
    ) {
      const error = agentSessionFailureSentence({ kind: failure.kind }, 'rejection', {
        agentName: formatAgentTypeLabel(turn.agent),
        retryControl: true
      })
      return { ...turn, error }
    }
  }
  const end = snapshot.items.findLast((r) => r.body.kind === 'turn' && isRootAgentJournalItem(r))
  if (end?.body.kind !== 'turn' || end.body.state !== 'completed') {
    return
  }
  const takesOver = botGroupRoomTakesOver(groups, message)
  const id = botGroupTurnOperation(snapshot, end.itemId, undefined, takesOver)
  if (
    !id ||
    !automaticSend(snapshot, id) ||
    groups.store.operationMessage(id) ||
    botGroupLatestOperation(snapshot, end.itemId, takesOver) !== turn.operationId
  ) {
    return
  }
  if (!currentSource(groups, message, turn)) {
    return
  }
  const reply = botGroupCompletedReply(botGroupTurnItems(snapshot, id, [], takesOver))
  if (!reply || isQuietBotResult(reply.text)) {
    return
  }
  return { ...turn, resumedBy: id, reply: reply.text, ...botGroupTurnEndFields(end.body) }
}
