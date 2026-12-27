import { botGroupTurnHasSavedEnd } from '../../../../../shared/bots/bot-group'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { managerDecision } from './decision'
import type { WorkOrder, WorkReceipt } from './model'
import { directQuestion, nativeQuestion } from './repair-approval'
import { compact } from './reuse-evidence'
import { identifiedTurn } from './wiring-evidence'

function samePerson(a: SessionRow, b: SessionRow) {
  return a.turn.botId === b.turn.botId && a.turn.sessionId === b.turn.sessionId
}

function nativeMail({ turn, post }: SessionRow) {
  return (
    turn.mailbox &&
    post.id.startsWith(`mail:${turn.sessionId}:`) &&
    post.turns.length === 1 &&
    post.turns[0].operationId === turn.operationId &&
    post.author.kind === 'bot' &&
    post.author.id === turn.botId &&
    !post.mentioned &&
    !post.fromItems &&
    !post.fromReports &&
    !post.triggeredBy &&
    !post.mailFollowUp
  )
}

// A new read while the same installer works does not by itself change their
// earlier acceptance. A cancellation, an ordinary unanswered request or any
// actual reply is never a read acknowledgement.
function readFrom(row: SessionRow, manager: SessionRow) {
  const { post, turn } = row
  const peer = manager.turn.botId
  return (
    nativeMail(row) &&
    !post.requester &&
    post.answeredBy?.id === peer &&
    !turn.error &&
    !turn.failure &&
    !turn.revoked &&
    !turn.continuedBy &&
    !turn.workerDispatchIds?.length &&
    !turn.handedOff?.length &&
    !turn.mailed?.some((id) => id !== peer) &&
    turn.answer === undefined
  )
}

function noNewOpinion({ post, turn }: SessionRow) {
  return (
    !post.turns[0].reply &&
    !post.turns[0].answer &&
    (!botGroupTurnHasSavedEnd(turn) ||
      (turn.reply === null &&
        (turn.outcome === 'success' || (!turn.outcome && turn.openerKeepsTurn))))
  )
}

function sameDecision(order: WorkOrder, row: SessionRow, groupName: string) {
  const { reply, answer } = row.turn
  const scope = { kind: 'seat', revision: order.revision, people: [], beneficiary: [] }
  const approved = (text: string) => managerDecision(text, order.target.label, scope) === 'approve'
  if (!reply || !answer || !approved(reply)) {
    return false
  }
  let unchanged = false
  for (const clause of answer
    .split(/[。！!，,；;\r\n]+/)
    .map(compact)
    .filter(Boolean)) {
    const status = /^(?:本单|审批|原)?(?:决定|结论)(?:仍|依然)(?:为|是)(.+)$/.exec(clause)
    if (status && approved(status[1])) {
      unchanged = true
      continue
    }
    const receipt =
      /^(?:我)?(?:将|会|已)?(?:单独)?(?:在|回)([\p{L}\d]*?)(?:原|本)(?:话题|群)(?:补发|发出?|发送)(?:[一二三四五六七八九十\d]+字)?回执$/u.exec(
        clause
      )
    if (receipt && groupName.startsWith(receipt[1])) {
      continue
    }
    if (
      !/^(?:原|本)(?:话题|群)(?:和|与|及)(?:两个|两|2个)?版本已(?:核对|确认|核实)$/.test(clause) &&
      !/^(?:原单|本单|原审批|原决定)(?:不变|未变)$/.test(clause)
    ) {
      return false
    }
  }
  return unchanged
}

// Checking the ordering of already recorded actions does not authorize anything.
// Require the named group, actual acceptance and the referenced approval number.
function reportedOrder(
  row: SessionRow,
  build: SessionRow,
  approval: SessionRow,
  groupName: string
) {
  const { reply, answer } = row.turn
  if (reply !== null || !answer || !build.turn.reply) {
    return false
  }
  const match =
    /^(?:已(?:核实|核对|确认)[，,])?([\p{L}\d]*?)(?:原|本)(?:群|话题)(?:最新(?:一条)?)?(?:已完成的)?[「“]([^」”]+)[」”]在第(\d+)条(?:审批|批准)(?:之)?后[。！!]?$/u.exec(
      compact(answer)
    )
  return (
    !!match &&
    groupName.startsWith(match[1]) &&
    match[2] === compact(build.turn.reply).replace(/[。！!]+$/, '') &&
    Number(match[3]) === approval.post.sequence
  )
}

// Only a real exchange with the currently accepted installer can qualify a
// supplementary statement. A later role change, failure or refusal ends the chain.
export function reuseMail(
  order: WorkOrder,
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[]
) {
  const group = company.groups.find((g) => g.id === order.posted?.groupId)
  if (!group) {
    return receipts
  }
  const result = [...receipts]
  let build: SessionRow | undefined
  let last: SessionRow | undefined
  let approval: SessionRow | undefined
  let answered: SessionRow | undefined
  for (const [i, row] of rows.entries()) {
    const receipt = result[i]
    const { turn } = row
    if (receipt.role === 'manager') {
      answered = undefined
      if (turn.mailbox && build && last && approval) {
        const peer =
          nativeMail(row) &&
          !!turn.answer?.trim() &&
          (nativeQuestion(last, row) || (last.turn.openerKeepsTurn && directQuestion(build, row)))
        if (peer) {
          if (receipt.action === 'review' && sameDecision(order, row, group.name)) {
            result[i] = { ...receipt, action: 'approve' }
          } else if (
            receipt.action === 'review' &&
            reportedOrder(row, build, approval, group.name)
          ) {
            result[i] = { ...receipt, action: 'note' }
          }
          if (result[i].action === 'approve' || result[i].action === 'note') {
            answered = row
          }
        }
      }
      if (turn.mailbox && receipt.action === 'approve' && !answered) {
        result[i] = { ...receipt, action: 'review' }
      }
      if (result[i].action !== 'note') {
        approval = result[i].action === 'approve' ? row : undefined
      }
    }
    if (receipt.role !== 'engineering') {
      continue
    }
    const reading =
      build && answered && approval && samePerson(row, build) && readFrom(row, answered)
    if (receipt.action === 'build' && turn.mailbox && !reading) {
      result[i] = { ...receipt, action: 'review' }
      build = undefined
    } else if (receipt.action === 'build' && identifiedTurn(turn)) {
      build = row
    } else if (
      receipt.action === 'review' &&
      reading &&
      noNewOpinion(row) &&
      (!turn.mailed?.length || rows.some((r) => samePerson(r, rows[0]) && nativeQuestion(row, r)))
    ) {
      result[i] = { ...receipt, action: 'note' }
    } else {
      build = undefined
    }
    last = row
    answered = undefined
  }
  return result
}
