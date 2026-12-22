import {
  botGroupCompletedReply,
  botGroupTurnEndFields,
  botGroupTurnHasSavedEnd
} from '../../shared/bots/bot-group'
import {
  botGroupTurnContinued,
  indexBotGroupTurnStretches
} from '../../shared/bots/bot-group-journal'
import {
  botGroupSendOperation,
  type BotGroupTakesOver
} from '../../shared/bots/bot-group-turn-takeovers'
import { isQuietBotResult } from '../../shared/bot-quiet-result'
import type { BotGroupRuntime } from './bot-group-runtime'

type TurnSnapshot = Parameters<typeof botGroupTurnContinued>[0]

/** Saves the end of each earlier post a later person post took this turn over from: what it said
 *  before the next post joined, and which post went on. Call inside the store's transaction. */
export function settleContinuedGroupTurns(
  groups: Pick<BotGroupRuntime, 'store'>,
  snapshot: TurnSnapshot,
  turnItemId: string,
  sessionId: string,
  takesOver: BotGroupTakesOver
): boolean {
  const previous = new Set(botGroupTurnContinued(snapshot, turnItemId, takesOver))
  // A peer's answer can arrive inside the original turn. Settle that receipt now, the
  // same way completedGroupReplies does on the next post, even if the room goes quiet.
  const operations = new Set(previous)
  for (const submission of snapshot.submissions) {
    if (
      submission.dispatchState === 'accepted' &&
      submission.answeredInTurn?.via === 'steer' &&
      submission.answeredInTurn.turnItemId === turnItemId
    ) {
      operations.add(botGroupSendOperation(submission))
    }
  }
  if (!operations.size) {
    return false
  }
  const read = indexBotGroupTurnStretches(snapshot, takesOver)
  let changed = false
  for (const operationId of operations) {
    const message = groups.store.operationMessage(operationId)
    const turn = message?.turns.find(
      (candidate) => candidate.operationId === operationId && candidate.sessionId === sessionId
    )
    if (!message || !turn || turn.continuedBy !== undefined) {
      continue
    }
    const { items: rows, continuedBy, openerKeepsTurn } = read(operationId, turn.workerDispatchIds)
    const joinedMail =
      openerKeepsTurn &&
      turn.mailbox &&
      !botGroupTurnHasSavedEnd(turn) &&
      !turn.answer &&
      !turn.revoked &&
      !turn.error
    if (!joinedMail && !previous.has(operationId)) {
      continue
    }
    const row = rows.find((item) => item.body.kind === 'turn')
    const said = botGroupCompletedReply(rows)?.text ?? null
    const settled = openerKeepsTurn
      ? { ...turn, reply: null, openerKeepsTurn }
      : {
          ...turn,
          reply: said && !isQuietBotResult(said) ? said : null,
          continuedBy,
          ...(row?.body.kind === 'turn' ? botGroupTurnEndFields(row.body) : {})
        }
    groups.store.update({
      ...message,
      turns: message.turns.map((candidate) =>
        candidate.operationId === operationId ? settled : candidate
      )
    })
    changed = true
  }
  return changed
}
