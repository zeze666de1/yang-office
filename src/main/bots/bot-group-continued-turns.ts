import {
  botGroupReplyWithPreview,
  botGroupTurnEndFields,
  botGroupTurnHasSavedEnd
} from '../../shared/bots/bot-group'
import {
  botGroupTurnContinued,
  botGroupTurnOperation,
  indexBotGroupTurnStretches
} from '../../shared/bots/bot-group-journal'
import {
  botGroupSendOperation,
  type BotGroupTakesOver
} from '../../shared/bots/bot-group-turn-takeovers'
import { isQuietBotResult } from '../../shared/bot-quiet-result'
import type { BotGroupRuntime } from './bot-group-runtime'

type TurnSnapshot = Parameters<typeof botGroupTurnContinued>[0]

// Some ACP agents place the second prompt in a running turn, then open its own turn.
// The completion feed reports only the latest request. Recover the earlier post by
// the prompt's explicit scope, never by proximity or the employee's name.
function precedingPost(snapshot: TurnSnapshot, turnItemId: string, takesOver: BotGroupTakesOver) {
  const current = snapshot.items.find((item) => item.itemId === turnItemId)?.body
  if (current?.kind !== 'turn' || !current.userItemId) {
    return
  }
  const prompt = snapshot.items.find((item) => item.itemId === current.userItemId)
  const scope = prompt?.turnScope
  if (
    prompt?.body.kind !== 'message' ||
    prompt.body.role !== 'user' ||
    scope?.kind !== 'turn' ||
    scope.turnItemId === turnItemId
  ) {
    return
  }
  const earlier = botGroupTurnOperation(snapshot, scope.turnItemId, undefined, takesOver)
  const next = botGroupTurnOperation(snapshot, turnItemId, undefined, takesOver)
  if (earlier && next && earlier !== next && takesOver(earlier) && takesOver(next)) {
    return { operationId: earlier, itemId: scope.turnItemId, next }
  }
  return undefined
}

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
  const separate = precedingPost(snapshot, turnItemId, takesOver)
  if (separate) {
    operations.add(separate.operationId)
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
    const row = rows.find((item) => item.body.kind === 'turn')
    const independent =
      separate?.operationId === operationId &&
      row?.itemId === separate.itemId &&
      row.body.kind === 'turn' &&
      row.body.state === 'completed' &&
      row.body.outcome === 'success' &&
      read(separate.next).items.some(
        (item) => item.itemId === turnItemId && item.body.kind === 'turn'
      ) &&
      !continuedBy &&
      !openerKeepsTurn &&
      !botGroupTurnHasSavedEnd(turn) &&
      !turn.answer &&
      !turn.revoked &&
      !turn.error &&
      !turn.resumedBy &&
      !turn.frozenItems
    if (!independent && !joinedMail && !previous.has(operationId)) {
      continue
    }
    const projected = botGroupReplyWithPreview(rows)
    const said = projected && !isQuietBotResult(projected.text) ? projected : null
    if (independent && !said) {
      continue
    }
    const settled = openerKeepsTurn
      ? { ...turn, reply: null, replyPreview: undefined, openerKeepsTurn }
      : {
          ...turn,
          reply: said?.text ?? null,
          replyPreview: continuedBy ? undefined : said?.preview,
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
