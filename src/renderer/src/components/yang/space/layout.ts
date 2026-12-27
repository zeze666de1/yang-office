import { roomKeys } from '../rooms/catalog'
import { floorStyles, roomTemplate, wallStyles } from '../rooms/modules'
import { chair, dimensions, geometry, LayoutError, table, templateId } from './geometry'
import { floorChoices } from './levels'
import { assignSeat, inheritSeats, packSeat, unpackSeat } from './reservations'
import { spaceSchema } from './schema'
import type { Piece, RoomPlan, RoomRef, Space, SpaceEdit, SpaceLayout, SpaceResult } from './types'

export { floorChoices }

export function roomFor(room: RoomRef, space: Space): RoomPlan {
  const saved = space.rooms.find((r) => r.id === room.id)
  if (saved) {
    return structuredClone(saved)
  }
  const { pieces, floorStyleId, wallStyleId } = roomTemplate(room.key)
  return {
    id: room.id,
    key: room.key,
    floorStyleId,
    wallStyleId,
    pieces: pieces.map((p) => ({
      ...p,
      instanceId: templateId(room.id, p.instanceId),
      parentId: p.parentId ? templateId(room.id, p.parentId) : undefined
    }))
  }
}

const rendered = new WeakMap<RoomPlan, SpaceLayout | null>()
const defaults = new WeakMap<Space, Map<string, RoomPlan>>()

// A first visit must offer exactly the same chairs and click targets as a later edit.
// Keep untouched templates transient. Looking at the lift must not migrate any records.
export function displayPlan(room: RoomRef, space: Space): RoomPlan {
  const saved = space.rooms.find((r) => r.id === room.id)
  if (saved) {
    return saved
  }
  const plans = defaults.get(space) ?? new Map<string, RoomPlan>()
  const found = plans.get(room.id)
  if (found?.key === room.key) {
    return found
  }
  const plan = roomFor(room, space)
  plans.set(room.id, plan)
  defaults.set(space, plans)
  return plan
}

export function liveLayout(room: RoomRef, space: Space) {
  return renderPlan(displayPlan(room, space), space.revision)
}

export function layoutFor(room: RoomRef, space: Space): SpaceLayout | undefined {
  const plan = space.rooms.find((r) => r.id === room.id)
  return plan && renderPlan(plan, space.revision)
}

function renderPlan(plan: RoomPlan, revision: number) {
  if (!rendered.has(plan)) {
    try {
      rendered.set(plan, geometry(plan, revision))
    } catch {
      // Retain the record across missing templates. Never block entry to an old room.
      rendered.set(plan, null)
    }
  }
  return rendered.get(plan) ?? undefined
}

function checkedFloor(space: Space, id: string) {
  if (!floorChoices(space).some((f) => f.id === id)) {
    throw new LayoutError('没有找到目标楼层。')
  }
}

function getPlan(space: Space, room: RoomRef): RoomPlan {
  const saved = space.rooms.find((r) => r.id === room.id)
  if (saved) {
    return saved
  }
  const plan = roomFor(room, space)
  space.rooms.push(plan)
  return plan
}

function moveSet(pieces: Piece[], root: Piece, x: number, y: number) {
  const group = pieces.filter((p) => p === root || p.parentId === root.instanceId)
  const dx = x - root.x
  const dy = y - root.y
  for (const p of group) {
    p.x += dx
    p.y += dy
    if (p.depth !== undefined) {
      p.depth += dy
    }
  }
  return group
}

function change(space: Space, edit: SpaceEdit, touched: Set<string>) {
  if (edit.type === 'addFloor') {
    const title = edit.title.trim()
    const code = `${space.floors.length + 5}F`
    const id = edit.id ?? code
    if (
      ['四楼', '顶楼', '项目'].includes(title) ||
      floorChoices(space).some((f) => f.title === title || f.id === id)
    ) {
      throw new LayoutError('楼层名称或编号已经使用。')
    }
    space.floors.push({ id, title, code })
    return
  }
  if (edit.type === 'addRoom') {
    const office = edit.office
    checkedFloor(space, office.floorId)
    if (
      !office.id.startsWith('office/') ||
      office.id.length <= 7 ||
      space.offices.some((old) => old.id === office.id) ||
      !roomKeys.some((key) => key === office.key)
    ) {
      throw new LayoutError('请为新办公室选用现有房型和独立门牌。')
    }
    space.offices.push({ ...office })
    getPlan(space, office)
    touched.add(office.id)
    return
  }
  if (edit.type === 'moveRoom') {
    checkedFloor(space, edit.floorId)
    if (
      edit.roomId.startsWith('site/') ||
      edit.roomId.startsWith('director/') ||
      ['lobby', 'project'].includes(edit.roomId)
    ) {
      throw new LayoutError('大厅和项目入口留在一楼，总监室跟随部门搬迁。')
    }
    space.moves = space.moves.filter((m) => m.roomId !== edit.roomId)
    space.moves.push({ roomId: edit.roomId, floorId: edit.floorId, order: edit.order })
    const office = space.offices.find((o) => o.id === edit.roomId)
    if (office) {
      office.floorId = edit.floorId
    }
    return
  }
  const { room } = edit
  touched.add(room.id)
  if (edit.type === 'reset') {
    const prefix = templateId(room.id, '')
    if (
      space.rooms.some(
        (r) => r.id !== room.id && r.pieces.some((p) => p.instanceId.startsWith(prefix))
      )
    ) {
      throw new LayoutError('请先取回搬往其他房间的原装家具。')
    }
    // Keep user additions and constructed sets. Restoring the template must not erase them.
    const extra = space.rooms.find((r) => r.id === room.id)?.pieces ?? []
    space.storage = [...space.storage, ...extra].filter((p) => !p.instanceId.startsWith(prefix))
    for (const p of space.storage) {
      if (p.parentId?.startsWith(prefix)) {
        p.parentId = undefined
      }
      p.personId = undefined
      p.sessionId = undefined
    }
    space.rooms = space.rooms.filter((r) => r.id !== room.id)
    if (space.offices.some((o) => o.id === room.id)) {
      getPlan(space, room)
    }
    return
  }
  const plan = getPlan(space, room)
  if (edit.type === 'finish') {
    plan.floorStyleId = edit.floorStyleId ?? plan.floorStyleId
    plan.wallStyleId = edit.wallStyleId ?? plan.wallStyleId
    if (
      !floorStyles.some((s) => s.id === plan.floorStyleId) ||
      !wallStyles.some((s) => s.id === plan.wallStyleId)
    ) {
      throw new LayoutError('墙面或地板样式不可用。')
    }
    return
  }
  if (edit.type === 'put') {
    if (
      space.storage.some((p) => p.instanceId === edit.piece.instanceId) ||
      space.rooms.some((r) => r.pieces.some((p) => p.instanceId === edit.piece.instanceId))
    ) {
      throw new LayoutError('这件物品已经登记过。', edit.piece.instanceId)
    }
    plan.pieces.push(structuredClone(edit.piece))
    return
  }
  const list = edit.type === 'restore' ? space.storage : plan.pieces
  const piece = list.find((p) => p.instanceId === edit.instanceId)
  if (!piece) {
    throw new LayoutError('原物件已经移走，请重新选取。', edit.instanceId)
  }
  switch (edit.type) {
    case 'restore': {
      const group = moveSet(list, piece, edit.x, edit.y)
      if (piece.parentId) {
        throw new LayoutError('请将整套家具一起取出。')
      }
      piece.parentId = edit.parentId
      space.storage = list.filter((p) => !group.includes(p))
      for (const item of group) {
        unpackSeat(space, room.id, item)
      }
      plan.pieces.push(...group)
      break
    }
    case 'move': {
      const target = edit.to ? getPlan(space, edit.to) : plan
      const group = moveSet(list, piece, edit.x, edit.y)
      if (target !== plan) {
        plan.pieces = list.filter((p) => !group.includes(p))
        target.pieces.push(...group)
        touched.add(target.id)
      }
      if (edit.parentId !== undefined || target !== plan || chair(piece)) {
        piece.parentId = edit.parentId || undefined
      }
      break
    }
    case 'rotate':
      for (const p of list) {
        if (p === piece || p.parentId === piece.instanceId) {
          p.flipX = !p.flipX
          p.x = piece.x * 2 - p.x
        }
      }
      break
    case 'remove': {
      const group = moveSet(list, piece, piece.x, piece.y)
      plan.pieces = list.filter((p) => !group.includes(p))
      piece.parentId = undefined
      for (const p of group) {
        packSeat(space, room.id, p)
      }
      space.storage.push(...group)
      break
    }
    case 'assign':
      if (!chair(piece)) {
        throw new LayoutError('请先选择一把工作椅。', piece.instanceId)
      }
      assignSeat(space, room.id, piece, touched, edit.personId, edit.sessionId)
      break
    case 'bind':
      if (!table(piece) && dimensions(piece).mount !== 'table') {
        throw new LayoutError('请选择桌子或桌面物件。', edit.instanceId)
      }
      piece.tool = edit.tool
      break
  }
}

export function previewSpace(edits: SpaceEdit | readonly SpaceEdit[], before: Space): SpaceResult {
  try {
    const space = structuredClone(before)
    inheritSeats(before, space)
    const touched = new Set<string>()
    const batch = Array.isArray(edits) ? edits : [edits]
    if (!batch.length) {
      return { ok: false, error: '没有要应用的改动。' }
    }
    for (const edit of batch) {
      change(space, edit, touched)
    }
    const parsed = spaceSchema.safeParse(space)
    if (!parsed.success) {
      return { ok: false, error: '请核对门牌、物件编号与摆放位置。' }
    }
    for (const plan of parsed.data.rooms) {
      if (touched.has(plan.id)) {
        rendered.set(plan, geometry(plan, before.revision))
      }
    }
    inheritSeats(space, parsed.data)
    return { ok: true, space: parsed.data }
  } catch (err) {
    return err instanceof LayoutError
      ? { ok: false, error: err.message, instanceId: err.instanceId }
      : { ok: false, error: '暂时无法核实房间布置，请重试。' }
  }
}
