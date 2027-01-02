import { isManager } from '../../../../../shared/yang-company/dispatch'
import type { BotGroupMessage } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { deliveredBy } from '../chat/delivery-sources'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { requiresEngineer } from './brief'
import { continuationPost, continuationReceipts } from './continuation'
import { deliverySteers, sameTicket } from './delivery-steers'
import { directQuestion, repairReceipts } from './repair-approval'
import { reuseReceipts } from './reuse-approval'
import { seatFollowUp, seatSurvey } from './seat-plan'
import { seatRow } from './reuse-evidence'
import { beneficiaryNames, confirmedSelection, designCheck, peerUpdate } from './seat-replies'
import { readPeerAnswer, wiringRoom } from './wiring-evidence'
import { crewInstruction, managerDecision, progressOnly, repairReply } from './decision'
import { workTag, type WorkAssignment, type WorkOrder, type WorkReceipt } from './model'

export {
  canBuild,
  currentRepairProof,
  decisionFor,
  handoff,
  latestDecision,
  latestRepair,
  productionOf,
  workStage
} from './work-stage'
export { deskKit, originalVersion, requiresEngineer, workBrief } from './brief'

export function workLeads(order: WorkOrder, company: Company) {
  if (requiresEngineer(order)) {
    return []
  }
  const target = order.target
  const candidates = company.people.filter(
    (p) => p.seated && company.bots.some((b) => b.id === p.id && !b.paused)
  )
  if (target.kind === 'delivery') {
    return candidates.filter((p) => p.id === target.botId)
  }
  return candidates.filter(
    (p) =>
      (p.profile.departmentId === 'design' || p.profile.departmentId === 'production') &&
      p.profile.position === 'director' &&
      p.profile.employment === 'regular'
  )
}

export function workLead(order: WorkOrder, company: Company) {
  return workLeads(order, company).at(0)
}

export function receivedBy(
  message: BotGroupMessage,
  order: WorkOrder,
  botId: string,
  recipient: 'manager' | 'producer'
): WorkAssignment {
  const turn = message.turns.find((t) => t.botId === botId)
  if (
    !turn ||
    turn.error ||
    turn.revoked ||
    message.author.kind !== 'owner' ||
    message.automationRun ||
    !message.text.includes(workTag(order))
  ) {
    throw new Error('未查到这次提需的接手人，先回原群看看。')
  }
  return {
    groupId: message.groupId,
    threadId: message.threadId,
    postId: message.id,
    sequence: message.sequence,
    botId,
    sessionId: turn.sessionId,
    operationId: turn.operationId,
    recipient
  }
}

export { managerDecision }

function roleOf(company: Company, id: string): WorkReceipt['role'] {
  const dept = company.people.find((p) => p.id === id)?.profile.departmentId
  if (!dept) {
    return 'user'
  }
  switch (dept) {
    case 'works':
    case 'eng':
      return 'engineering'
    case 'design':
      return 'design'
    case 'production':
      return 'production'
    case 'qa':
      return 'quality'
    default:
      return 'user'
  }
}

export function assignmentRows(order: WorkOrder, rows: readonly SessionRow[]) {
  const posted = order.posted
  if (!posted) {
    return []
  }
  const local = rows.filter(
    ({ post, turn, room }) =>
      room === (posted.threadId ?? posted.groupId) &&
      post.threadId === posted.threadId &&
      post.groupId === posted.groupId &&
      !post.automationRun &&
      !turn.revoked
  )
  const found = local.filter(
    ({ post, turn }) =>
      (post.id === posted.postId &&
        post.sequence === posted.sequence &&
        post.author.kind === 'owner' &&
        post.text.includes(workTag(order)) &&
        turn.botId === posted.botId &&
        turn.sessionId === posted.sessionId &&
        turn.operationId === posted.operationId) ||
      (post.author.kind !== 'owner' &&
        post.rootRequestId === posted.postId &&
        post.rootSequence === posted.sequence &&
        post.sequence > posted.sequence)
  )
  const chain = found.filter((row) => sameTicket(order, row))
  const root = chain.find(({ post }) => post.id === posted.postId)
  if (!root) {
    return []
  }
  chain.push(...deliverySteers(order, root, local))
  chain.sort((a, b) => a.post.sequence - b.post.sequence)
  const checks = local.filter(
    (row) => designCheck(order, row, chain) || continuationPost(order, row, chain)
  )
  const selected = checks.length
    ? [...chain, ...checks].sort((a, b) => a.post.sequence - b.post.sequence)
    : chain
  return order.seatReuse || order.continuation ? selected.map(seatRow) : selected
}

export function observe(
  order: WorkOrder,
  company: Company,
  rows: readonly SessionRow[],
  deliveries: readonly Delivery[]
): WorkReceipt[] {
  const assignment = order.posted
  if (!assignment) {
    return []
  }
  const names = company.bots.map((b) => b.name).sort((a, b) => b.length - a.length)
  const expand = order.intent === 'expand'
  const beneficiary = beneficiaryNames(order, company)
  const assigned = assignmentRows(order, rows)
  const root = assigned.find(({ post }) => post.id === assignment.postId)
  if (!root) {
    return []
  }
  const roomTitle = wiringRoom(order, root)
  const projectDirectory = expand
    ? /\n本群项目目录\s*·\s*\x60([^\x60\r\n]+)\x60\s*$/.exec(root.post.text)?.[1]
    : undefined
  const latest =
    root.turn.continuedBy && order.target.kind === 'delivery' && order.intent === 'make'
      ? assigned.findLast(({ post }) => post.author.kind === 'owner')
      : undefined
  const report = latest
    ? assigned.filter((row) => row.post.author.kind !== 'owner' || row === latest)
    : assigned
  const receipts: WorkReceipt[] = []
  for (const row of report) {
    const { post, turn, answer, room } = row
    const handoffs = assigned
      .filter(
        (r) =>
          r.post.sequence > post.sequence &&
          r.post.id === `handoff:${turn.operationId}:${r.turn.botId}`
      )
      .map((r) => r.turn.botName)
    const scope = {
      people: names,
      survey:
        row === root
          ? seatSurvey(order, root, assigned, (id) => roleOf(company, id) === 'design')
          : undefined,
      orderId: expand ? order.id : undefined,
      projectDirectory,
      revision: order.revision,
      beneficiary: [...beneficiary],
      kind: order.target.kind,
      layoutVersion: order.target.version,
      roomTitle,
      groupTitle: expand
        ? company.groups.find((g) => g.id === assignment.groupId)?.name
        : undefined,
      handoffs,
      roomId: order.target.roomId,
      title: order.target.label.split(' · ')[0],
      asked: expand
        ? assigned.filter((r) => directQuestion(row, r)).map((r) => r.turn.botName)
        : [],
      ...(expand && peerUpdate(row, assigned) && seatFollowUp(receipts, report))
    }
    const approver =
      assignment.recipient !== 'producer' &&
      turn.botId === assignment.botId &&
      turn.sessionId === assignment.sessionId &&
      company.bots.some(
        (bot) => bot.id === turn.botId && !bot.paused && isManager(company.directory, bot)
      )
    const role = approver
      ? 'manager'
      : expand && turn.botId === order.target.botId
        ? 'user'
        : roleOf(company, turn.botId)
    const repair = order.target.kind === 'software' && role === 'engineering'
    const files = deliveries.filter(
      (f) =>
        f.room === room &&
        (expand || repair
          ? (repair || role === 'production') &&
            f.person === turn.botId &&
            f.operation === turn.operationId
          : deliveredBy(f, turn.botId, turn.operationId))
    )
    let action: WorkReceipt['action'] = 'review'
    if (turn.error || turn.failure || (turn.outcome && turn.outcome !== 'success')) {
      action = 'blocked'
    } else if (post.author.kind === 'owner' && post.id !== assignment.postId && row !== latest) {
      if (role === 'design' && confirmedSelection(order, row)) {
        action = 'deliver'
      }
    } else if (
      approver &&
      post.id !== assignment.postId &&
      turn.outcome === 'success' &&
      !answer &&
      (expand || order.target.kind === 'tool' || order.target.kind === 'software') &&
      readPeerAnswer(root, assigned, post, turn)
    ) {
      action = 'note'
    } else if (answer && turn.outcome === 'success') {
      if (approver) {
        const statement = answer.replace(workTag(order), '').trim()
        action = managerDecision(statement, order.target.label, scope)
        if (
          action === 'escalate' &&
          order.intent === 'structure' &&
          (!/影响|涉及范围/.test(answer) || !/还原|回退|回滚|恢复/.test(answer))
        ) {
          action = 'review'
        }
        if (
          action === 'review' &&
          post.id !== assignment.postId &&
          progressOnly(statement, scope)
        ) {
          action = 'note'
        }
      } else if (repair) {
        action = repairReply(answer, files.length > 0)
      } else if (order.target.kind === 'tool') {
        // Links to the existing tool and its trial files are references, not a delivery.
        if (
          role === 'engineering' &&
          crewInstruction(answer.replace(workTag(order), ''), role, names, true, scope)
        ) {
          action = 'build'
        }
      } else if (
        expand &&
        crewInstruction(answer.replace(workTag(order), ''), role, names, false, scope)
      ) {
        action = role === 'engineering' ? 'build' : 'deliver'
      } else if (
        files.length &&
        (!expand || !/转贴|转发|引用|代交|待核|未交|未完成|作废|撤回(?:本|此|前|原)/.test(answer))
      ) {
        action = 'deliver'
      } else if (role === 'quality' && /^现场复试[：:]\s*通过[。！!\s]*$/.test(answer.trim())) {
        action = 'test'
      }
    }
    receipts.push({
      botId: turn.botId,
      operationId: turn.operationId,
      sessionId: turn.sessionId,
      revision: order.revision,
      sequence: post.sequence,
      action,
      role,
      deliveryIds: files.map((f) => f.id)
    })
  }
  const reviewed = order.seatReuse
    ? reuseReceipts(order, company, report, receipts, deliveries)
    : repairReceipts(order, company, report, receipts, deliveries)
  return continuationReceipts(order, company, report, reviewed, deliveries)
}
