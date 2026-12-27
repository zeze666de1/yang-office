import { botGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { crewInstruction } from './decision'
import { clauses } from './repair-approval'
import { references } from './reuse-evidence'
import { workTag, type WorkOrder, type WorkReceipt } from './model'
import { identifiedTurn } from './wiring-evidence'
import { latestDecision, productionOf } from './work-stage'

export type Continuation = NonNullable<WorkOrder['continuation']>

export function continuationMark(root: string, stopId: string, deliveryId: string) {
  return `【继续工位 ${root}·${stopId}·${deliveryId}】`
}

function stopped(row: SessionRow) {
  const { turn } = row
  return (
    turn.outcome === 'cancellation' &&
    !turn.reply &&
    !turn.answer &&
    !turn.failure &&
    !turn.error &&
    !turn.revoked &&
    !turn.handedOff?.length &&
    !turn.mailed?.length &&
    !turn.continuedBy &&
    !turn.workerDispatchIds?.length
  )
}

// The original submission is never retried. A separate owner post is linked
// by its persisted id, exact scope and stopped operation, not a copied tag.
export function continuationPost(
  order: WorkOrder,
  { post, turn }: SessionRow,
  chain: SessionRow[]
) {
  const next = order.continuation
  const origin = order.posted
  if (
    !next ||
    !origin ||
    order.intent !== 'expand' ||
    order.target.kind !== 'seat' ||
    post.id !== next.messageId ||
    post.author.kind !== 'owner' ||
    post.turns.length !== 1 ||
    post.rootRequestId ||
    post.triggeredBy ||
    post.memorySource ||
    post.fromReports ||
    post.fromItems ||
    turn.mailbox ||
    turn.botId !== next.botId ||
    turn.sessionId !== next.sessionId ||
    turn.operationId === next.stopId ||
    (next.operationId && next.operationId !== turn.operationId) ||
    (next.sequence && next.sequence !== post.sequence) ||
    (post.text !== next.request && !post.text.startsWith(`${next.request}\n\n`)) ||
    !next.request.includes(workTag(order)) ||
    !next.request.endsWith(continuationMark(origin.postId, next.stopId, next.deliveryId))
  ) {
    return false
  }
  const prior = chain.find((r) => r.turn.operationId === next.stopId)
  return (
    !!prior &&
    stopped(prior) &&
    prior.turn.botId === turn.botId &&
    prior.turn.sessionId === turn.sessionId &&
    post.sequence > prior.post.sequence &&
    prior.post.rootRequestId === origin.postId
  )
}

// This snapshot is evidence for a request to the installer only. The actual
// order still ends in a cancellation and cannot pass productionOf until the
// installer answers the new owner post in person.
export function previousSeatWork(
  order: WorkOrder,
  rows: SessionRow[],
  company: Company,
  files: readonly Delivery[]
) {
  const posted = order.posted
  const stop = rows.at(-1)
  const record = order.receipts.at(-1)
  if (
    !posted ||
    order.intent !== 'expand' ||
    order.target.kind !== 'seat' ||
    !stop ||
    !stopped(stop) ||
    stop.post.rootRequestId !== posted.postId ||
    stop.post.rootSequence !== posted.sequence ||
    record?.role !== 'engineering' ||
    record.action !== 'blocked' ||
    record.operationId !== stop.turn.operationId ||
    record.botId !== stop.turn.botId ||
    record.sessionId !== stop.turn.sessionId ||
    record.sequence !== stop.post.sequence ||
    record.revision !== order.revision ||
    rows.length !== order.receipts.length
  ) {
    return
  }
  const before = { ...order, continuation: undefined, receipts: order.receipts.slice(0, -1) }
  const installer = before.receipts.findLast((r) => r.role === 'engineering' && r.action !== 'note')
  const decision = latestDecision(before)
  const production = productionOf(before)
  if (
    !decision ||
    decision.action !== 'approve' ||
    installer?.action !== 'build' ||
    installer.botId !== record.botId ||
    installer.sessionId !== record.sessionId ||
    production?.deliveryIds.length !== 1
  ) {
    return
  }
  const room = posted.threadId ?? posted.groupId
  const file = files.find(
    (f) =>
      f.room === room &&
      f.id === production.deliveryIds[0] &&
      f.person === production.botId &&
      f.operation === production.operationId
  )
  const group = company.groups.find((g) => g.id === posted.groupId)
  if (
    !group ||
    group.hostId !== 'local' ||
    group.remoteMembers?.length ||
    !file?.sha256 ||
    !/\.json$/i.test(file.filename) ||
    (posted.threadId && !group.threads?.some((t) => t.id === posted.threadId))
  ) {
    return
  }
  const project = projectOf(company.directory, group)
  const members = botGroupRoom(group, posted.threadId).members
  const person = company.people.find((p) => p.id === record.botId && p.seated)
  const bot = company.bots.find((b) => b.id === record.botId && !b.paused)
  const member = members.find((m) => m.botId === record.botId && m.sessionId === record.sessionId)
  if (
    !bot ||
    !person ||
    !member ||
    (person.profile.departmentId !== 'works' && person.profile.departmentId !== 'eng') ||
    project.archivedAt ||
    isReleased(project, group, bot.id)
  ) {
    return
  }
  return {
    before,
    posted,
    stop,
    decision,
    installer,
    production,
    file,
    sha256: file.sha256,
    group,
    project,
    bot,
    member
  }
}

// In this direct reply the object can be implicit. Only the worker's own
// unqualified acceptance and unambiguous unchanged-scope facts count.
function takesOver(order: WorkOrder, row: SessionRow) {
  const [first, ...rest] = clauses(row, order)
  if (!first) {
    return false
  }
  const text = first.replace(
    /^(?:由我|我|工务部?|工程部?)?(?:确认|同意|愿意|可以|已|仍可)?(?:继续|恢复|再次)(?=接手|负责|承办|办理|安装|施工)/,
    ''
  )
  const work = /^(?:接手|负责|承办|办理)(?:这张单|本单|原单|安装|施工)?$/.test(text)
    ? '接手工位安装'
    : text
  const exact = references(order, order.target.label.split(' · ')[0])
  return (
    crewInstruction(work, 'engineering', [], false, {
      kind: 'seat',
      people: [],
      beneficiary: [],
      revision: order.revision,
      layoutVersion: order.target.version,
      roomId: order.target.roomId
    }) &&
    rest.every(
      (line) =>
        exact(line) ||
        /^(?:已(?:核对|核实|确认)(?:原件|原批准|原单|安装单|现场|留版|[、和与及])+|(?:原件|原单|安装单|版次|现场|范围|批准)(?:不变|一致|未变|无误)|(?:按|沿用)(?:原件|原单|原方案)(?:继续)?(?:办理|安装|施工)?)$/.test(
          line
        )
    )
  )
}

export function continuationReceipts(
  order: WorkOrder,
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[],
  files: readonly Delivery[]
) {
  const request = order.continuation
  if (!request) {
    return receipts
  }
  const i = rows.findIndex((r) => r.post.id === request.messageId)
  if (i === -1) {
    return receipts
  }
  const row = rows[i]
  const { turn } = row
  const receipt = receipts[i]
  if (
    receipt.action !== 'review' ||
    receipt.role !== 'engineering' ||
    !identifiedTurn(turn) ||
    !turn.reply?.trim() ||
    turn.answer ||
    turn.mailed?.length ||
    turn.handedOff?.length ||
    turn.continuedBy ||
    turn.openerKeepsTurn ||
    turn.workerDispatchIds?.length
  ) {
    return receipts
  }
  const proof = previousSeatWork(
    { ...order, receipts: receipts.slice(0, i) },
    rows.slice(0, i),
    company,
    files
  )
  if (
    !proof ||
    request.approvalId !== proof.decision.operationId ||
    request.deliveryId !== proof.file.id ||
    request.sha256 !== proof.sha256 ||
    request.stopId !== proof.stop.turn.operationId ||
    !takesOver(order, row)
  ) {
    return receipts
  }
  const next = [...receipts]
  next[i] = { ...receipt, action: 'build' }
  return next
}
