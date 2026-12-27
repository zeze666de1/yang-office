import {
  previewDesk,
  previewSpace,
  roomFor,
  seatAssignments,
  seatInventory,
  type DeskPattern,
  type RoomRef,
  type Space,
  type SpaceEdit
} from '../space'
import type { Installation, WorkOrder } from './model'

export type Location = {
  room: RoomRef
  seatId: string
  deskId: string
  personId: string
  sessionId?: string
}

export type Members = Parameters<typeof seatAssignments>[3]

export type Proposal = Location & {
  ok: true
  before: Space
  space: Space
  kind: 'desk' | 'borrow'
  edits: readonly SpaceEdit[]
  revision: number
  orderId: string
  previous?: Installation['previous']
}

export function preservesSeats(
  plan: Location & { before: Space; space: Space },
  roster: readonly string[],
  members: Members
) {
  const { room, personId, seatId, before, space, sessionId } = plan
  if (members || sessionId) {
    if (!members?.some((m) => m.botId === personId && m.sessionId === sessionId)) {
      return false
    }
  }
  const assigned = seatAssignments(room, roster, before, members)
  assigned.delete(personId)
  const after = seatAssignments(room, [...roster, personId], space, members)
  return (
    after.get(personId)?.instanceId === seatId &&
    [...assigned].every(([id, piece]) => after.get(id)?.instanceId === piece.instanceId)
  )
}

export function seatProposal(
  order: WorkOrder,
  room: RoomRef,
  personId: string,
  before: Space,
  sessionId: string | undefined,
  roster: readonly string[],
  members?: Members,
  pattern?: DeskPattern
): Proposal | { ok: false; error: string } {
  if (!!order.seatReuse !== !!pattern) {
    return { ok: false, error: '请重新核对原桌椅的共用摆法。' }
  }
  if (
    !personId ||
    !room.id ||
    !roster ||
    (order.target.roomId && order.target.roomId !== room.id) ||
    (order.target.botId && order.target.botId !== personId)
  ) {
    return { ok: false, error: '请先核对房间和工位主人。' }
  }
  if (
    (room.id.startsWith('site/') || sessionId || members) &&
    !members?.some((m) => m.botId === personId && m.sessionId === sessionId)
  ) {
    return { ok: false, error: '这位同事已经离场或换了项目会话。' }
  }
  const plan = roomFor(room, before)
  if (
    plan.pieces.some(
      (piece) => piece.personId === personId && (!piece.sessionId || piece.sessionId === sessionId)
    )
  ) {
    return { ok: false, error: '这位同事已有位置，去现场看看吧。' }
  }
  const inventory = seatInventory(room, roster, before, members)
  const unpinned = inventory.assigned.get(personId)
  const free = pattern ? [] : unpinned ? [unpinned] : inventory.free
  const retain = inventory.retain.filter(
    (edit) => edit.type !== 'assign' || edit.personId !== personId
  )
  const common = { room, personId, sessionId, before, orderId: order.id, revision: order.revision }
  for (const item of free) {
    if (!item.parentId) {
      continue
    }
    const tools = plan.pieces.flatMap((p) =>
      (p.instanceId === item.parentId || p.parentId === item.parentId) && p.tool
        ? [{ instanceId: p.instanceId, link: p.tool }]
        : []
    )
    if (tools.some(({ link }) => link.personId !== personId)) {
      continue
    }
    const seatId = item.instanceId
    const edits: SpaceEdit[] = [
      ...retain,
      { type: 'assign', room, instanceId: seatId, personId, sessionId }
    ]
    const preview = previewSpace(edits, before)
    if (preview.ok) {
      const proposal: Proposal = {
        ...preview,
        ...common,
        edits,
        kind: 'borrow',
        seatId,
        deskId: item.parentId,
        previous: { personId: item.personId, sessionId: item.sessionId, tools }
      }
      if (preservesSeats(proposal, roster, members)) {
        return proposal
      }
    }
  }
  if (unpinned) {
    return { ok: false, error: '本人已有可用位置，先到现场核对桌边工具和同事。' }
  }
  const result = previewDesk(
    room,
    {
      orderId: order.id,
      ownerId: personId,
      costId: order.source?.operationId ?? order.posted?.operationId
    },
    before,
    personId,
    sessionId,
    pattern
  )
  if (!result.ok) {
    return result
  }
  const edits = [...retain, ...result.edits]
  const preview = previewSpace(edits, before)
  if (!preview.ok) {
    return preview
  }
  const proposal: Proposal = {
    ...common,
    ...preview,
    deskId: result.desk.instanceId,
    seatId: result.chair.instanceId,
    edits,
    kind: 'desk'
  }
  return preservesSeats(proposal, roster, members)
    ? proposal
    : { ok: false, error: '这套摆法会挤掉原来的同事，请重新核对整间名册。' }
}
