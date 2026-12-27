import type { BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { deliveredBy } from '../chat/delivery-sources'
import type { SessionRow, WorkRecord, WorkshopItem } from '../workshop/history'
import { originalVersion } from './brief'
import { hasDecisionText } from './decision'
import type { WorkOrder } from './model'

function intactTurn(turn: SessionRow['turn']) {
  return (
    !!turn.botId?.trim() &&
    !!turn.sessionId?.trim() &&
    !!turn.operationId?.trim() &&
    !turn.error &&
    !turn.failure &&
    !turn.revoked
  )
}

export function identifiedTurn(turn: SessionRow['turn']) {
  return intactTurn(turn) && turn.outcome === 'success'
}

// Detached follow-up replies omit mailed and handedOff. Only the original post can
// prove the recipient. Never replace the visible reply or discard a later change.
function sentQuestion({ post, turn }: SessionRow, recipient: string) {
  const saved = post.turns.find((t) => t.operationId === turn.operationId)
  if (!saved?.mailed?.includes(recipient)) {
    return false
  }
  if (turn === saved) {
    return true
  }
  return (
    post.turns.length === 1 &&
    post.author.kind === 'bot' &&
    post.author.id === turn.botId &&
    identifiedTurn(saved) &&
    saved.botId === turn.botId &&
    saved.sessionId === turn.sessionId &&
    saved.mailbox &&
    turn.mailbox &&
    !!saved.reply?.trim() &&
    turn.reply === saved.reply &&
    turn.answer === saved.answer &&
    !saved.continuedBy &&
    !turn.continuedBy &&
    !saved.openerKeepsTurn &&
    !turn.openerKeepsTurn &&
    !saved.handedOff?.length &&
    !turn.handedOff?.length &&
    turn.mailed === undefined &&
    JSON.stringify(saved.workerDispatchIds ?? []) === JSON.stringify(turn.workerDispatchIds ?? [])
  )
}

export function questionEnvelope(from: SessionRow, to: SessionRow) {
  const { post, turn } = to
  return (
    from.post.sequence < post.sequence &&
    sentQuestion(from, turn.botId) &&
    turn.mailbox &&
    post.author.kind === 'bot' &&
    post.author.id === turn.botId &&
    post.requester?.id === from.turn.botId &&
    !post.requester.told &&
    !post.answeredBy &&
    !post.fromItems &&
    !post.fromReports &&
    !post.mentioned
  )
}

// A native inbox entry can establish who was assigned before the recipient replies.
// It does not establish a completed turn, a delivery or an accepted repair.
export function receivedQuestion(from: SessionRow, to: SessionRow) {
  const { turn } = to
  return (
    questionEnvelope(from, to) &&
    intactTurn(turn) &&
    !turn.openerKeepsTurn &&
    !turn.continuedBy &&
    (turn.outcome === 'success' ||
      (turn.outcome === undefined && turn.reply === undefined && turn.answer === undefined))
  )
}

function plainRead(turn: SessionRow['turn']) {
  return turn.outcome === 'success' && !turn.openerKeepsTurn && !turn.mailed?.length
}

export function silentMail(post: BotGroupMessage, turn: SessionRow['turn']) {
  return plainRead(turn) && emptyMail(post, turn)
}

function emptyMail(post: BotGroupMessage, turn: SessionRow['turn']) {
  return (
    intactTurn(turn) &&
    post.author.kind === 'bot' &&
    post.author.id === turn.botId &&
    post.turns.length === 1 &&
    !post.mailFollowUp &&
    !post.mentioned &&
    !post.fromItems &&
    !post.fromReports &&
    !post.triggeredBy &&
    !post.automationRun &&
    !!turn.mailbox &&
    turn.reply === null &&
    turn.answer === undefined &&
    !turn.continuedBy &&
    !turn.handedOff?.length &&
    !turn.workerDispatchIds?.length &&
    !post.turns[0].reply &&
    !post.turns[0].answer &&
    !hasDecisionText(post.text)
  )
}

// Match a native request, its peer answer and the asker's silent read. The display
// text is not an identifier. An empty unrelated turn must still require review.
export function readPeerAnswer(
  root: SessionRow,
  rows: readonly SessionRow[],
  post: BotGroupMessage,
  turn: SessionRow['turn']
) {
  return plainRead(turn) && peerReadEnvelope(root, rows, post, turn)
}

// The caller must check how this read ended, including any outgoing mail.
export function peerReadEnvelope(
  root: SessionRow,
  rows: readonly SessionRow[],
  post: BotGroupMessage,
  turn: SessionRow['turn']
) {
  const peer = post.answeredBy?.id
  if (
    !peer ||
    peer === turn.botId ||
    !root.turn.mailed?.includes(peer) ||
    !identifiedTurn(root.turn) ||
    root.turn.botId !== turn.botId ||
    root.turn.sessionId !== turn.sessionId ||
    post.requester ||
    !emptyMail(post, turn)
  ) {
    return false
  }
  return rows.some(
    ({ post: request, turn: response }) =>
      request.sequence > root.post.sequence &&
      request.sequence < post.sequence &&
      request.author.kind === 'bot' &&
      request.author.id === peer &&
      request.requester?.id === turn.botId &&
      !request.requester.told &&
      response.botId === peer &&
      response.mailbox &&
      identifiedTurn(response) &&
      !!response.answer?.trim()
  )
}

export function wiringRoom(order: WorkOrder, root: SessionRow) {
  const { target } = order
  if ((target.kind !== 'tool' && !order.seatReuse) || !target.roomId || !target.version) {
    return undefined
  }
  // The second line of workBrief identifies the original room and its layout.
  // Do not infer a room name from the recipient's free-form reply.
  const line = root.post.text.split('\n', 2)[1]?.trim().split(' · ')
  if (
    !line ||
    line.pop() !== originalVersion(target) ||
    (target.part && line.pop() !== target.part)
  ) {
    return undefined
  }
  return line.length > 1 ? line.at(-1) : undefined
}

export function wiringCrew(order: WorkOrder) {
  const receipt = order.receipts.findLast(
    (r) => r.revision === order.revision && r.role === 'engineering'
  )
  if (
    order.target.kind === 'tool' &&
    receipt?.sessionId &&
    receipt.sequence !== undefined &&
    order.posted &&
    receipt.sequence > order.posted.sequence
  ) {
    return receipt
  }
  return undefined
}

// A native generated image carries a journal item suffix. A relay is never the trial's original.
export function trialFile({ trial, files, turn, room }: WorkRecord) {
  if (!trial) {
    return undefined
  }
  return files.find(
    (f) =>
      f.room === room &&
      !!f.sha256 &&
      deliveredBy({ ...f, relays: [] }, turn.botId, turn.operationId)
  )
}

// A trial tag alone proves that somebody asked for a test. Require a subsequent result.
export function verifiedUse(order: WorkOrder, item: WorkshopItem) {
  const { target, installation } = order
  if (
    installation?.kind !== 'tool' ||
    installation.revision !== order.revision ||
    item.id !== target.id ||
    item.station !== target.station
  ) {
    return
  }
  return item.history?.find((record) => {
    const { turn, room, post, calls } = record
    if (
      !target.projectId ||
      room !== target.projectId ||
      turn.botId !== target.botId ||
      (target.sessionId && turn.sessionId !== target.sessionId) ||
      turn.error ||
      turn.revoked ||
      turn.outcome !== 'success' ||
      turn.operationId === target.toolOperationId ||
      post.automationRun ||
      post.createdAt <= installation.at ||
      !Number.isFinite(post.createdAt)
    ) {
      return false
    }
    const logged = item.server && calls.some((c) => c.server === item.server && c.status === '完成')
    return !!logged || !!trialFile(record)
  })
}
