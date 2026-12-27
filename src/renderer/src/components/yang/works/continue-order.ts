import { useAppStore } from '@/store'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { AssetLibrary } from '../assets'
import { postOrder } from '../company/native-group'
import type { Company } from '../company/roster'
import { currentSpace, seatInventory, spaceHistory, type Space } from '../space'
import type { SessionRow } from '../workshop/history'
import { continuationMark, previousSeatWork, type Continuation } from './continuation'
import { staffLabel } from './identity'
import { workTag, type WorkOrder } from './model'
import { readAssignment, recipients, requireCurrent } from './orders'
import { currentSeatPattern } from './seat-reuse'
import { checkKit, occupant } from './seating'
import { getWorksProgress, reviseWork } from './store'

type Records = {
  order: WorkOrder
  company: Company
  deliveries: readonly Delivery[]
  library: AssetLibrary | null
  evidence: SessionRow[]
}

function offerFor({ order, company, deliveries, library, evidence }: Records, space: Space) {
  const profile = useAppStore.getState().activeOrcaProfileId
  if (
    !profile ||
    (library && profile !== library.companyId) ||
    order.installation ||
    order.checked ||
    order.continuation ||
    order.status !== 'making' ||
    order.sending ||
    company.state !== 'ready' ||
    company.problem ||
    !company.groupsLoaded ||
    evidence.at(-1)?.turn.outcome !== 'cancellation' ||
    !recipients(order, company).length ||
    spaceHistory().problem ||
    space !== currentSpace() ||
    order.target.version !== String(space.revision)
  ) {
    return
  }
  const proof = previousSeatWork(order, evidence, company, deliveries)
  if (!proof || proof.member.stoppedThroughSequence !== proof.stop.post.sequence) {
    return
  }
  const { stop, bot, decision, file, posted, sha256 } = proof
  const original = /\n本群项目目录\s*·\s*\x60([^\x60\r\n]+)\x60/.exec(evidence[0].post.text)?.[1]
  if (
    original &&
    (!proof.project.projectSource ||
      normalizeRuntimePathForComparison(proof.project.projectSource.path) !==
        normalizeRuntimePathForComparison(original))
  ) {
    return
  }
  const { place, id, members } = occupant(order.target, company, space)
  if (seatInventory(place, place.seats, space, members).assigned.has(id)) {
    return
  }
  currentSeatPattern(order, company, space, library)
  const who = staffLabel(company, bot.id)
  const author = staffLabel(company, file.person)
  if (!who || !author) {
    return
  }
  const body = [
    `请继续办理原群第 ${posted.sequence} 条的工位单，工单第 ${order.revision} 版，${order.target.label}。`,
    `上次跟进已停下。请核对原批准、${author}交的安装单和现场。`,
    '请本人直接说明是否继续接手工位安装。有变化请说明原因。原单未变时，不用重做、找经理再批或点名其他人。'
  ].join('')
  const mark = continuationMark(posted.postId, stop.turn.operationId, file.id)
  const data: Omit<Continuation, 'messageId'> = {
    botId: bot.id,
    sessionId: stop.turn.sessionId,
    stopId: stop.turn.operationId,
    approvalId: decision.operationId,
    deliveryId: file.id,
    sha256,
    request: `@${bot.name} ${workTag(order)} ${body}\n${mark}`
  }
  return { profile, body, who, author, data, proof, updatedAt: order.updatedAt }
}

export type SeatOffer = NonNullable<ReturnType<typeof offerFor>>

export function stillAvailable(records: Records, offer: SeatOffer, space: Space) {
  try {
    const fresh = offerFor(records, space)
    return (
      fresh &&
      fresh.profile === offer.profile &&
      offer.updatedAt === fresh.updatedAt &&
      fresh.who === offer.who &&
      JSON.stringify(offer.data) === JSON.stringify(fresh.data)
    )
  } catch {
    return false
  }
}

export async function prepareContinuation(records: Records, signal: AbortSignal) {
  const { order, library, deliveries } = records
  if (
    order.intent !== 'expand' ||
    order.continuation ||
    order.installation ||
    records.evidence.at(-1)?.turn.outcome !== 'cancellation'
  ) {
    return
  }
  if (order.seatReuse) {
    await library?.ready()
  }
  requireCurrent(order, signal)
  const offer = offerFor(records, currentSpace())
  if (!offer) {
    return
  }
  const { before, file, sha256 } = offer.proof
  if ((await checkKit(before, deliveries, sha256)) !== file.id) {
    return
  }
  requireCurrent(order, signal)
  return offer
}

export async function continueSeat(records: Records, offer: SeatOffer, signal: AbortSignal) {
  const { order, company, deliveries } = records
  const changed = '现场、经办人或原交件已变，请重新核对原群回执。'
  const latest = await readAssignment(order, company, deliveries, signal)
  const current = { ...records, order: latest.order, evidence: latest.rows }
  if (!stillAvailable(current, offer, currentSpace())) {
    throw new Error(changed)
  }
  const checked = await prepareContinuation(current, signal)
  if (!checked || !stillAvailable(current, offer, currentSpace())) {
    throw new Error(changed)
  }
  const { group, posted, project } = checked.proof
  const continuation = { ...offer.data, messageId: createNonSecureContextUuid() }
  let marked: WorkOrder | undefined
  const sent = await postOrder(
    {
      room: group,
      threadId: posted.threadId,
      kind: 'work',
      continuation: true,
      directory: company.directory,
      peer: null,
      project: {
        ...project,
        leadId: continuation.botId,
        brief: continuation.request,
        due: '',
        acceptance: ''
      },
      expectedLeadId: continuation.botId,
      messageId: continuation.messageId,
      workRevision: order.revision,
      check: () => {
        requireCurrent(order, signal)
        const saved = getWorksProgress(order.id)
        if (!saved || !stillAvailable({ ...current, order: saved }, offer, currentSpace())) {
          throw new Error(changed)
        }
        // Commit just before the native send. A missing acknowledgement is not
        // evidence of failure and must not lead to another request after restart.
        marked = reviseWork(order, { continuation })
      }
    },
    signal
  )
  if (
    !marked ||
    sent.id !== continuation.messageId ||
    sent.sequence <= checked.proof.stop.post.sequence ||
    sent.groupId !== group.id ||
    sent.threadId !== posted.threadId ||
    sent.rootRequestId ||
    sent.turns.length !== 1 ||
    sent.turns[0].botId !== continuation.botId ||
    sent.turns[0].sessionId !== continuation.sessionId
  ) {
    throw new Error('没有核实本人的续办回执，请查看原群，未再次发送。')
  }
  return readAssignment(marked, company, deliveries, signal)
}
