import type { AssetLibrary } from '../assets'
import type { Company } from '../company/roster'
import { pieceKinds } from '../rooms/modules'
import { currentSpace, deskPattern, seatInventory, type DeskPattern, type Space } from '../space'
import type { SeatReuseRef, WorkOrder } from './model'
import { occupant, seatRequest, workPlaces } from './seating'
import { locateInstalled } from './site'
import {
  canWithdrawSeatDraft,
  installationAt,
  submitWorksRequest,
  withdrawnSeatDraft,
  worksForCompany
} from './store'

export type { SeatReuseRef } from './model'

type Available = { ref: SeatReuseRef; summary: string }
type Source = Available & { pattern: DeskPattern }
type Blocked = { reason: string }
type Library = AssetLibrary | null | undefined
const changed = '原工位或摆法有变化，请重新查看原桌椅。'

function sameReference(a: SeatReuseRef, b: SeatReuseRef) {
  return (
    a.sourceOrderId === b.sourceOrderId &&
    a.sourceOrderRevision === b.sourceOrderRevision &&
    a.sourceRoomId === b.sourceRoomId &&
    a.sourceLayoutRevision === b.sourceLayoutRevision &&
    a.deskId === b.deskId &&
    a.seatId === b.seatId
  )
}

function describe({ desk, seat, dx, dy }: DeskPattern) {
  const size = (piece: DeskPattern['seat']) => {
    const label = pieceKinds.find((k) => k.id === piece.kindId)?.label ?? piece.kindId
    return `${label}宽 ${piece.width}%、高 ${piece.height}%（${piece.flipX ? '镜像' : '原方向'}）`
  }
  const offset = [
    dx && `${dx > 0 ? '右' : '左'}${Math.abs(dx)}%`,
    dy && `${dy > 0 ? '下' : '上'}${Math.abs(dy)}%`
  ]
    .filter(Boolean)
    .join('、')
  return `按房间宽高计算，${size(desk)}，${size(seat)}。椅子相对桌子${offset || '居中'}。`
}

function sourceFor(
  instanceId: string,
  company: Company,
  space: Space,
  library: Library
): Source | Blocked | undefined {
  const piece = space.rooms.flatMap((r) => r.pieces).find((p) => p.instanceId === instanceId)
  if (!piece?.origin?.orderId) {
    return
  }
  if (!library || company.state !== 'ready' || company.problem || !company.groupsLoaded) {
    return { reason: '正在核对原件与共用范围。' }
  }
  const source = worksForCompany(library.companyId).find((o) => o.id === piece.origin?.orderId)
  if (!source || source.intent !== 'expand' || source.target.kind !== 'seat') {
    return
  }
  const original = [source, ...source.history].find(
    (r) => r.installation?.kind === 'desk' && r.installation.instanceIds.includes(instanceId)
  )
  if (!original) {
    return
  }
  const saved = installationAt(source, original.revision)
  const site = saved && locateInstalled(saved, space)
  if (!saved || !site || site.personId !== source.target.botId || space !== currentSpace()) {
    return { reason: changed }
  }
  if (original.status !== 'complete' || !original.checked) {
    return { reason: '原工位尚未完成现场复试，请先核实原单。' }
  }
  const { deskId, seatId, room } = site
  const pattern = deskPattern(room, space, deskId, seatId)
  if (!pattern) {
    return { reason: changed }
  }
  for (const id of [deskId, seatId]) {
    const part = space.rooms.find((r) => r.id === room.id)?.pieces.find((p) => p.instanceId === id)
    if (part?.origin?.orderId !== source.id || part.origin.ownerId !== site.personId) {
      return { reason: changed }
    }
    const target = { roomId: room.id, instanceId: id, slot: part.kindId }
    const frame = library.frame(target)
    if (!frame && library.history(target).at(-1)?.result) {
      return { reason: '原桌椅的图样暂时无法核对。' }
    }
    if (
      frame &&
      (frame.state !== 'adopted' ||
        !['shared', 'public', 'borrowed'].includes(library.access(target, frame.ref)))
    ) {
      return { reason: '这套桌椅含专用、试装中或已停止共用的部件。' }
    }
  }
  const ref = {
    sourceOrderId: source.id,
    sourceOrderRevision: original.revision,
    sourceRoomId: room.id,
    sourceLayoutRevision: saved.saved,
    deskId,
    seatId
  }
  return { ref, summary: describe(pattern), pattern }
}

export function readSeatReuse(
  instanceId: string,
  company: Company,
  space: Space,
  library: Library
): Available | Blocked | undefined {
  const found = sourceFor(instanceId, company, space, library)
  if (!found || 'reason' in found) {
    return found
  }
  return { ref: found.ref, summary: found.summary }
}

function resolve(ref: SeatReuseRef, company: Company, space: Space, library: Library) {
  const found = sourceFor(ref.deskId, company, space, library)
  if (!found || 'reason' in found || !sameReference(ref, found.ref)) {
    throw new Error(found && 'reason' in found ? found.reason : changed)
  }
  return found
}

function checkDestination(target: WorkOrder['target'], company: Company, space: Space) {
  const { place, id, members } = occupant(target, company, space)
  if (seatInventory(place, place.seats, space, members).assigned.has(id)) {
    throw new Error('这位同事在目标房间已有座位，请先核对现场。')
  }
}

export function currentSeatPattern(
  order: WorkOrder,
  company: Company,
  space: Space,
  library: Library
) {
  if (!order.seatReuse) {
    return undefined
  }
  if (withdrawnSeatDraft(order)) {
    throw new Error('这张草稿已撤下，请回到原桌按当前摆法另提。')
  }
  const original = resolve(order.seatReuse, company, space, library)
  const request = order.history[0] ?? order
  if (
    !request.description.endsWith(original.summary) ||
    order.target.roomId === original.ref.sourceRoomId
  ) {
    throw new Error(changed)
  }
  checkDestination(order.target, company, space)
  return original.pattern
}

export function prepareSeatReuse(
  ref: SeatReuseRef,
  destinationRoomId: string,
  personId: string,
  company: Company,
  space: Space,
  library: Library
) {
  const source = resolve(ref, company, space, library)
  const place = workPlaces(company, space).find((p) => p.id === destinationRoomId)
  if (!library || !place || place.id === ref.sourceRoomId) {
    throw new Error('请在另一间房中选择实际缺座的在岗同事。')
  }
  const target = seatRequest(place, personId, company, space)
  checkDestination(target, company, space)
  const prior = worksForCompany(library.companyId).find(
    (o) =>
      o.intent === 'expand' &&
      o.target.roomId === place.id &&
      o.target.botId === personId &&
      !['restored', 'declined', 'complete'].includes(o.status)
  )
  if (prior) {
    if (
      prior.status === 'draft' &&
      !prior.posted &&
      !prior.sending &&
      prior.seatReuse &&
      prior.target.sessionId === target.sessionId &&
      sameReference(prior.seatReuse, ref)
    ) {
      try {
        currentSeatPattern(prior, company, space, library)
      } catch (error) {
        if (error instanceof Error && error.message === changed && canWithdrawSeatDraft(prior)) {
          throw new Error('原摆法已变。请到工务间核对原工位单，撤下旧草稿后再借用。')
        }
        throw error
      }
      return prior
    }
    throw new Error('这位同事在目标房间已有工位单，请先到工务间查看原单。')
  }
  return submitWorksRequest({
    intent: 'expand',
    target,
    seatReuse: source.ref,
    description: `请按以下共用摆法独立增设一套工位，保留原有座位和通道。${source.summary}`
  })
}
