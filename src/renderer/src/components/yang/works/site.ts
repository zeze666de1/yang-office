import { canBuild, productionOf } from './dispatch'
import { reviseWork, getWorksProgress, installationAt, recordWithdrawal } from './store'
import type { Installation, WorkOrder, WorkTarget } from './model'
import {
  commitSpace,
  currentSpace,
  deskPattern,
  layoutFor,
  roomFor,
  seatAssignments,
  undoSpace,
  type DeskPattern,
  type Space,
  type SpaceEdit,
  type ToolLink
} from '../space'
import { owners } from '../space/reservations'
import { rememberSeats } from '../space/store'
import { preservesSeats, type Location, type Members, type Proposal } from './seat-proposal'

export { seatProposal, type Proposal } from './seat-proposal'

export function findPiece(space: Space, target: WorkTarget) {
  const id = target.instanceId ?? target.slotId
  if (!id) {
    return
  }
  const hits = space.rooms.flatMap((room) => {
    const piece = room.pieces.find((item) => item.instanceId === id)
    return piece ? [{ room, piece }] : []
  })
  if (hits.length === 1) {
    return hits[0]
  }
  if (
    !hits.length &&
    target.roomId &&
    target.roomKey &&
    !space.rooms.some((room) => room.id === target.roomId) &&
    !space.storage.some((piece) => piece.instanceId === id)
  ) {
    const room = roomFor({ id: target.roomId, key: target.roomKey }, space)
    const piece = room.pieces.find((item) => item.instanceId === id)
    if (piece) {
      return { room, piece }
    }
  }
  return hits.find(({ room }) => room.id === target.roomId)
}

export function visitSite(roomId: string, instanceId?: string, personId?: string) {
  window.dispatchEvent(
    new CustomEvent('yang:works:visit', {
      detail: { roomId, instanceId, personId }
    })
  )
}

export function sameTool(a?: ToolLink, b?: ToolLink) {
  return (
    !!a &&
    !!b &&
    a.personId === b.personId &&
    a.itemId === b.itemId &&
    a.station === b.station &&
    a.projectId === b.projectId
  )
}

function seatsMatch(space: Space, site: Location) {
  const { room, seatId, deskId, personId, sessionId } = site
  const layout = layoutFor(room, space)
  return (
    !!layout &&
    layout.seats.some(
      (seat) =>
        seat.instanceId === seatId && seat.personId === personId && seat.sessionId === sessionId
    ) &&
    layout.plan.pieces.some((p) => p.instanceId === seatId && p.parentId === deskId)
  )
}

export function locateInstalled(installed: Installation, space: Space): Location | undefined {
  const { seatId, personId, sessionId, instanceIds } = installed
  if (!seatId || !personId) {
    return
  }
  const room = space.rooms.find((r) => r.pieces.some((p) => p.instanceId === seatId))
  if (room) {
    const site = { room, deskId: instanceIds[0], seatId, personId, sessionId }
    if (seatsMatch(space, site)) {
      return site
    }
  }
  return undefined
}

function requireCurrent(order: WorkOrder) {
  if (getWorksProgress(order.id)?.updatedAt !== order.updatedAt) {
    throw new Error('原单有新意见，请重新预摆。')
  }
}

function matchesPattern(plan: Proposal, pattern: DeskPattern) {
  const result = deskPattern(plan.room, plan.space, plan.deskId, plan.seatId)
  const samePart = (a: DeskPattern['desk'], b: DeskPattern['desk']) =>
    a.kindId === b.kindId && a.flipX === b.flipX && a.width === b.width && a.height === b.height
  return (
    result &&
    samePart(result.desk, pattern.desk) &&
    samePart(result.seat, pattern.seat) &&
    Math.abs(result.dx - pattern.dx) < 1e-6 &&
    Math.abs(result.dy - pattern.dy) < 1e-6
  )
}

export function installSeat(
  order: WorkOrder,
  plan: Proposal,
  roster: readonly string[],
  members: Members,
  deliveryId?: string,
  pattern?: DeskPattern
) {
  requireCurrent(order)
  if (
    !!order.seatReuse !== !!pattern ||
    (pattern && (plan.kind !== 'desk' || !matchesPattern(plan, pattern)))
  ) {
    throw new Error('预摆与原桌椅的共用摆法不符，原布置未动。')
  }
  if (
    order.intent !== 'expand' ||
    order.installation ||
    (plan.kind === 'desk' &&
      (!deliveryId || !productionOf(order)?.deliveryIds.includes(deliveryId))) ||
    (plan.kind === 'borrow' && order.posted && !canBuild(order))
  ) {
    throw new Error('先核对这版施工决定和原工位。')
  }
  if (
    plan.orderId !== order.id ||
    plan.revision !== order.revision ||
    plan.room.id !== order.target.roomId ||
    plan.personId !== order.target.botId ||
    (order.target.sessionId && order.target.sessionId !== plan.sessionId) ||
    plan.before !== currentSpace() ||
    !seatsMatch(plan.space, plan) ||
    !preservesSeats(plan, roster, members)
  ) {
    throw new Error('房间已经改过了，请再看一次位置。')
  }
  const result = commitSpace(plan.edits, plan.before)
  if (!result.ok) {
    throw new Error(result.error)
  }
  const installation: Installation = {
    revision: order.revision,
    deliveryId,
    kind: plan.kind,
    roomId: plan.room.id,
    roomKey: plan.room.key,
    instanceIds: [plan.deskId, plan.seatId],
    seatId: plan.seatId,
    personId: plan.personId,
    sessionId: plan.sessionId,
    previous: plan.previous,
    saved: result.space.revision,
    at: Date.now()
  }
  try {
    if (!locateInstalled(installation, currentSpace())) {
      throw new Error('尚未核对到可抵达的座位，请去现场查看。')
    }
    return reviseWork(order, { installation, status: 'installed' })
  } catch (error) {
    if (currentSpace() !== result.space || !undoSpace().ok) {
      throw new Error('工位已变，工单未能记下安装，请先核对现场和原单。')
    }
    throw error
  }
}

export function withdrawSeat(
  order: WorkOrder,
  roster: readonly string[],
  members?: Members,
  revision = order.revision
) {
  requireCurrent(order)
  const before = currentSpace()
  const installed = installationAt(order, revision)
  const site = installed && locateInstalled(installed, before)
  if (
    !installed ||
    !site ||
    site.personId !== order.target.botId ||
    (installed.kind !== 'borrow' && installed.kind !== 'desk')
  ) {
    throw new Error('这张椅子已收起或换了主人，原布置不动。')
  }
  const { room, deskId, seatId } = site
  const borrowed = installed.kind === 'borrow'
  const occupied = seatAssignments(room, roster, before, members)
  if (
    [...occupied].some(([id, item]) => item.instanceId === seatId && id !== site.personId) ||
    (borrowed && installed.previous?.personId && occupied.has(installed.previous.personId))
  ) {
    throw new Error('旧座位已另有安排，请核实现场，其他同事的工位未动。')
  }
  const pieces = roomFor(room, before).pieces.filter(
    (p) => p.instanceId === deskId || p.parentId === deskId
  )
  const changed = pieces.some((p) =>
    borrowed
      ? p.tool &&
        !installed.previous?.tools?.some(
          (t) => t.instanceId === p.instanceId && sameTool(t.link, p.tool)
        )
      : p.origin?.orderId !== order.id || !installed.instanceIds.includes(p.instanceId) || !!p.tool
  )
  if (changed) {
    throw new Error('桌边多了物件或工具，请先移开它们。')
  }
  const edit: SpaceEdit = borrowed
    ? {
        type: 'assign',
        room,
        instanceId: seatId,
        personId: installed.previous?.personId,
        sessionId: installed.previous?.sessionId
      }
    : { type: 'remove', room, instanceId: deskId }
  const result = commitSpace(edit, before)
  if (!result.ok) {
    throw new Error(result.error)
  }
  let withdrawn: WorkOrder
  try {
    if (locateInstalled(installed, currentSpace())) {
      throw new Error('还未核对到释放结果，请去现场看看。')
    }
    withdrawn = recordWithdrawal(order, revision)
  } catch (error) {
    if (currentSpace() !== result.space || !undoSpace().ok) {
      throw new Error('布置已变，撤回记录未能保存，请核实现场。')
    }
    throw error
  }
  if (!borrowed && owners(result.space, room.id).delete(seatId)) {
    rememberSeats(result.space)
  }
  return withdrawn
}
