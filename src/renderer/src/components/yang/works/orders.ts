import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { botGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import {
  readBotGroupTranscript,
  reduceBotGroupTranscript,
  type BotGroupTranscript,
  type ReadRoom
} from '../../../../../shared/bots/bot-group-transcript'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import { managerFor } from '../../../../../shared/yang-company/dispatch'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { AssetLibrary } from '../assets'
import { handoffCopies } from '../building/stations/editions'
import { checkRoom, postOrder } from '../company/native-group'
import type { Company } from '../company/roster'
import { referenceImages, retainedReferences } from '../studio/reference-images'
import { roomRows } from '../workshop/history'
import {
  assignmentRows,
  latestDecision,
  observe,
  receivedBy,
  requiresEngineer,
  workBrief,
  workLeads,
  workStage
} from './dispatch'
import { workOrder, type WorkOrder } from './model'
import { currentSpace, type Space } from '../space'
import { workLocation } from './seating'
import { currentSeatPattern } from './seat-reuse'
import { getWorksProgress, reviseWork, withdrawnSeatDraft } from './store'
import { staffLabel } from './identity'
import { reportScreen, runningBuild } from './runtime'

export type Destination = {
  group: BotGroup
  threadId?: string
  botId: string
  sessionId: string
  name: string
}

export function recipients(order: WorkOrder, company: Company): Destination[] {
  if (withdrawnSeatDraft(order)) {
    return []
  }
  const { directory, groups, bots } = company
  const origin =
    order.posted ??
    order.sending ??
    order.history.toReversed().find((r) => r.posted)?.posted ??
    (order.target.groupId || order.target.threadId ? order.target : order.source)
  const engineer = requiresEngineer(order)
  const department = workLeads(order, company)
  return groups.flatMap((group) => {
    const project = projectOf(directory, group)
    if (
      group.hostId !== 'local' ||
      project.archivedAt ||
      group.remoteMembers?.length ||
      (origin?.groupId && origin.groupId !== group.id)
    ) {
      return []
    }
    const threadId = origin?.threadId
    if (threadId && !group.threads?.some((t) => t.id === threadId)) {
      return []
    }
    const members = bots.filter((b) => group.members.some((seat) => seat.botId === b.id))
    const leads = engineer
      ? [managerFor(directory, members)]
      : members.filter((b) => department.some((person) => person.id === b.id))
    const title = group.threads?.find((t) => t.id === threadId)?.title
    return leads.flatMap((lead) => {
      if (!lead || lead.paused || isReleased(project, group, lead.id)) {
        return []
      }
      const seat = botGroupRoom(group, threadId).members.find((m) => m.botId === lead.id)
      const immutable = order.posted ?? order.sending
      if (
        !seat ||
        (immutable && (immutable.botId !== lead.id || immutable.sessionId !== seat.sessionId))
      ) {
        return []
      }
      const name = [group.name, title, staffLabel(company, lead.id) ?? lead.name]
        .filter(Boolean)
        .join(' · ')
      return [{ group, threadId, botId: lead.id, sessionId: seat.sessionId, name }]
    })
  })
}

export function requireCurrent(order: WorkOrder, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const latest = getWorksProgress(order.id)
  if (!latest || latest.updatedAt !== order.updatedAt || latest.revision !== order.revision) {
    throw new Error('这张单已更新，请按最新要求办理。')
  }
}

export async function sendRequest(
  order: WorkOrder,
  destination: Destination,
  company: Company,
  deliveries: readonly Delivery[],
  signal: AbortSignal,
  library?: AssetLibrary | null,
  viewed: Space = currentSpace()
) {
  requireCurrent(order, signal)
  const { group, threadId, botId, sessionId } = destination
  if (
    order.posted ||
    !recipients(order, company).some(
      (option) =>
        option.group.id === group.id &&
        option.threadId === threadId &&
        option.botId === botId &&
        option.sessionId === sessionId
    )
  ) {
    throw new Error('原群、话题或接手同事已变化。请核对本单去向。')
  }
  const images = referenceImages(order.attachments)
  const room = threadId ?? group.id
  const original =
    order.target.kind === 'delivery'
      ? deliveries.find((f) => f.id === order.target.id && f.room === room)
      : undefined
  if (
    order.target.kind === 'delivery' &&
    (!original || (order.target.version && original.id !== order.target.version))
  ) {
    throw new Error('未找到原话题中指定的这一版，未发送。')
  }
  const files = retainedReferences(order.attachments)
    .map(({ id, version }) => {
      const row = deliveries.find((f) => f.id === id && f.room === room)
      if (!row || (version && version !== row.id)) {
        throw new Error('有参考件不在原话题，未转发。可回到原件选择留版。')
      }
      return row
    })
    .filter((file) => file.id !== original?.id)
  const copies = await handoffCopies(room, original ? [original, ...files] : files)
  const refs = copies.map((copy, index) =>
    [original && !index ? '指定原件 · 仅改这份留版' : '仅供参考 · 请保留原样', copy].join('\n')
  )
  const manager = requiresEngineer(order)
  const recipient = manager ? 'manager' : 'producer'
  const lead = company.bots.find((b) => b.id === botId)
  const site = workLocation(order, company, viewed)
  const reportedBuild =
    order.reportedBuild ??
    (order.target.kind === 'software' && !order.sending ? await runningBuild() : undefined)
  const reportedScreen =
    order.reportedScreen ??
    (order.target.kind === 'software' && !order.sending ? reportScreen() : undefined)
  const question = workBrief({ ...order, reportedBuild, reportedScreen }, company, site.roomTitle)
  const brief = [manager ? question : `@${lead?.name} ${question}`, ...refs].join('\n')
  const project = {
    ...projectOf(company.directory, group),
    leadId: botId,
    brief,
    due: '',
    acceptance: ''
  }
  if (order.seatReuse) {
    await library?.ready()
  }
  const check = (item: WorkOrder) => {
    requireCurrent(item, signal)
    if (site.physical && viewed !== currentSpace()) {
      const live = workLocation(item, company, currentSpace())
      if (site.location !== live.location || site.roomTitle !== live.roomTitle) {
        throw new Error('原件位置已变化，请重新核对交办内容。')
      }
    }
    if (item.seatReuse) {
      currentSeatPattern(item, company, currentSpace(), library)
    }
  }
  check(order)
  const sending = order.sending ?? {
    groupId: group.id,
    threadId,
    botId,
    sessionId,
    messageId: createNonSecureContextUuid()
  }
  const pending = order.sending
    ? order
    : reviseWork(order, { sending, reportedBuild, reportedScreen })
  const post = await postOrder(
    {
      room: group,
      threadId,
      project,
      peer: null,
      directory: company.directory,
      expectedLeadId: botId,
      kind: manager ? (order.intent === 'structure' ? 'structure' : 'repair') : 'work',
      messageId: sending.messageId,
      images,
      workRevision: order.revision,
      check: () => check(pending)
    },
    signal
  )
  if (
    post.groupId !== group.id ||
    post.threadId !== threadId ||
    post.id !== sending.messageId ||
    (post.images?.length ?? 0) !== images.length
  ) {
    throw new Error('原话题或图片回执不符，请在原群核对，未另投。')
  }
  const posted = receivedBy(post, order, botId, recipient)
  if (posted.sessionId !== sessionId) {
    throw new Error('接手人的会话已变化，请核对原帖。')
  }
  return reviseWork(pending, { posted, sending: undefined, status: manager ? 'sent' : 'making' })
}

export async function readAssignment(
  order: WorkOrder,
  company: Company,
  deliveries: readonly Delivery[],
  signal: AbortSignal
) {
  const posted = order.posted
  const destination = posted && recipients(order, company)[0]
  if (!posted || !destination) {
    throw new Error('原话题或接手人的会话已变化，暂时不能确认本次决定。')
  }
  const { group, threadId } = destination
  await checkRoom(group, company.directory, signal)
  const read: ReadRoom = (query) => {
    requireCurrent(order, signal)
    return callBotGroupRpc<BotGroupTranscript>(group, 'bots.groups.read', {
      groupId: group.id,
      threadId,
      ...query
    })
  }
  const active = () => !signal.aborted
  let data = await readBotGroupTranscript(read, null, undefined, active)
  while (data.hasEarlier && data.messages[0]?.sequence > posted.sequence) {
    const before = data.messages[0].sequence
    const page = await readBotGroupTranscript(read, null, before, active)
    const earlier = reduceBotGroupTranscript(data, { kind: 'earlier', page })
    if (!earlier?.messages.length || earlier.messages[0].sequence >= before) {
      throw new Error('未能读全原话题，先核对原群。')
    }
    data = earlier
  }
  requireCurrent(order, signal)
  if (
    data.group.id !== posted.groupId ||
    data.group.hostId !== group.hostId ||
    data.group.revision !== group.revision
  ) {
    throw new Error('原群刚有变化，请刷新回执。')
  }
  const currentMembers = botGroupRoom(data.group, threadId).members
  const rows = assignmentRows(order, roomRows(data, threadId ?? group.id)).filter(
    ({ turn }) =>
      currentMembers.some((m) => m.botId === turn.botId && m.sessionId === turn.sessionId) &&
      !isReleased(projectOf(company.directory, group), group, turn.botId)
  )
  const receipts = observe(order, company, rows, deliveries)
  const next = workOrder.parse({ ...order, receipts })
  const link = next.continuation
  if (link && !link.operationId) {
    const found = rows.find(({ post }) => post.id === link.messageId)
    if (found) {
      link.sequence = found.post.sequence
      link.operationId = found.turn.operationId
    }
  }
  const decision = latestDecision(next)
  if (decision?.operationId !== order.ownerDecisionId || decision?.action !== 'escalate') {
    next.owner = undefined
    next.ownerDecisionId = undefined
  }
  next.status = receipts.length
    ? workStage(next)
    : order.installation && order.target.kind !== 'software'
      ? order.status
      : 'blocked'
  const same =
    next.status === order.status &&
    next.owner === order.owner &&
    next.continuation?.operationId === order.continuation?.operationId &&
    JSON.stringify(next.receipts) === JSON.stringify(order.receipts)
  const current = same ? order : reviseWork(order, next)
  return { order: current, rows }
}
