import { isBotGroupPersonPost } from '../../../../../shared/bots/bot-group-turn-takeovers'
import type { SessionRow } from '../workshop/history'
import { workTag, type WorkOrder } from './model'

export function sameTicket(order: WorkOrder, { post, answer }: SessionRow) {
  return [post.text, answer ?? ''].every((line) =>
    [...line.matchAll(/【工务单 [^】\n]+】/g)].every(([tag]) => tag === workTag(order))
  )
}

// A native steer keeps the original assignment but moves its reply to the last person post.
export function deliverySteers(order: WorkOrder, root: SessionRow, local: readonly SessionRow[]) {
  if (
    order.intent !== 'make' ||
    order.target.kind !== 'delivery' ||
    order.posted?.recipient !== 'producer' ||
    !root.turn.continuedBy ||
    !isBotGroupPersonPost(root.post)
  ) {
    return []
  }
  const byOperation = new Map(local.map((row) => [row.turn.operationId, row]))
  const steps: SessionRow[] = []
  let current = root
  while (current.turn.continuedBy) {
    const next = byOperation.get(current.turn.continuedBy)
    if (
      !next ||
      current.turn.error ||
      current.turn.failure ||
      (current.turn.outcome && current.turn.outcome !== 'success') ||
      next.post.sequence <= current.post.sequence ||
      next.turn.botId !== root.turn.botId ||
      next.turn.sessionId !== root.turn.sessionId ||
      !isBotGroupPersonPost(next.post) ||
      !sameTicket(order, next)
    ) {
      return []
    }
    steps.push(next)
    current = next
  }
  return steps
}
