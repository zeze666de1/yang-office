import * as z from 'zod'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import { distance } from '../play/floor'
import type { RoomPoint } from '../rooms/layouts'
import { pieceSize } from '../rooms/modules'
import { chair as isChair, checkFootprint, dimensions, roomBoundary, table } from './geometry'
import { layoutFor, previewSpace, roomFor } from './layout'
import { spaceSchema } from './schema'
import type { Origin, Piece, RoomPlan, RoomRef, Space, SpaceEdit } from './types'

function candidates(plan: RoomPlan, kindId: string, near?: RoomPoint) {
  const { mount, width, height } = pieceSize(kindId)
  const rows: Piece[] = []
  const instanceId = createNonSecureContextUuid()
  if (mount === 'table') {
    for (const desk of plan.pieces.filter(table)) {
      const span = dimensions(desk)
      const dx = (span.width - width) / 2
      for (const offset of [0, -dx, dx]) {
        rows.push({
          instanceId,
          kindId,
          parentId: desk.instanceId,
          x: desk.x + offset,
          y: desk.y - span.height * 0.6
        })
      }
    }
  } else {
    const start = mount === 'wall' ? Math.max(16, height) : 26
    const bottom = mount === 'wall' ? 20 : 94
    for (let y = start; y <= bottom; y += 4) {
      for (let x = 6; x <= 94; x += 4) {
        rows.push({ instanceId, kindId, x, y })
      }
    }
  }
  const target = near ?? [50, 56]
  const gap = (p: Piece) => distance([p.x, p.y], target)
  return rows.sort((a, b) => gap(a) - gap(b))
}

export function findPlacement(
  room: RoomRef,
  kindId: string,
  space: Space,
  near?: RoomPoint,
  source?: string | { room: RoomRef; instanceId: string }
): Piece | undefined {
  const plan = roomFor(room, space)
  const boundary = roomBoundary(plan)
  const spots = candidates(plan, kindId, near)
  if (source !== undefined) {
    const from = typeof source === 'string' ? undefined : source.room
    const instanceId = typeof source === 'string' ? source : source.instanceId
    const items = from ? roomFor(from, space).pieces : space.storage
    const original = items.find((p) => p.instanceId === instanceId)
    if (!original || (!from && original.parentId) || original.kindId !== kindId) {
      return
    }
    // Existing desks can differ from the catalogue and move with their chairs and accessories.
    const exact = { instanceId, kindId, x: original.x, y: original.y }
    if (near) {
      spots.push(exact)
    } else {
      spots.unshift(exact)
    }
    for (const { x, y, parentId } of spots) {
      const piece = { ...original, x, y, parentId }
      if (checkFootprint(piece, plan.pieces, boundary)) {
        continue
      }
      const edit: SpaceEdit = from
        ? { type: 'move', room: from, to: room, instanceId, x, y, parentId }
        : { type: 'restore', room, instanceId, x, y, parentId }
      if (previewSpace(edit, space).ok) {
        return { instanceId, kindId, x, y, parentId }
      }
    }
    return
  }
  return spots.find(
    (piece) =>
      !checkFootprint(piece, plan.pieces, boundary) &&
      previewSpace({ type: 'put', room, piece }, space).ok
  )
}

// Reuse the piece constraints, but never accept identities, tools or absolute positions.
const patternSchema = lazyZodSchema(() => {
  const part = spaceSchema.shape.rooms.element.shape.pieces.element
    .pick({ kindId: true, width: true, height: true, flipX: true })
    .required()
  const shift = z.number().min(-100).max(100)
  return z.strictObject({ desk: part, seat: part, dx: shift, dy: shift })
})

export type DeskPattern = z.infer<typeof patternSchema>

function specification(piece: Piece) {
  const { width, height } = dimensions(piece)
  return { kindId: piece.kindId, width, height, flipX: !!piece.flipX }
}

// Works verifies the shared installation and its revision; use its exact pair, never a fallback.
export function deskPattern(
  room: RoomRef,
  space: Space,
  deskId: string,
  seatId: string
): DeskPattern | undefined {
  const plan = layoutFor(room, space)?.plan
  if (!plan || plan.key !== room.key) {
    return
  }
  const desk = plan.pieces.find((p) => p.instanceId === deskId)
  const seat = plan.pieces.find((p) => p.instanceId === seatId)
  if (!desk || !table(desk) || !seat || !isChair(seat) || seat.parentId !== deskId) {
    return
  }
  return {
    desk: specification(desk),
    seat: specification(seat),
    dx: seat.x - desk.x,
    dy: seat.y - desk.y
  }
}

type Proposal =
  | { ok: true; space: Space; edits: SpaceEdit[]; desk: Piece; chair: Piece }
  | { ok: false; error: string }

export function previewDesk(
  room: RoomRef,
  origin: Origin,
  space: Space,
  personId?: string,
  sessionId?: string,
  pattern?: DeskPattern
): Proposal {
  if (pattern !== undefined) {
    if (!personId?.trim() || (origin.ownerId && origin.ownerId !== personId)) {
      return { ok: false, error: '请先选好借用这套桌椅的同事。' }
    }
    const checked = patternSchema.safeParse(pattern)
    if (!checked.success) {
      return { ok: false, error: '这套桌椅的规格有误，请重新核对原件。' }
    }
    pattern = checked.data
  }
  const exists = (p: Piece) => p.origin?.orderId === origin.orderId
  if (space.rooms.some((r) => r.pieces.some(exists)) || space.storage.some(exists)) {
    return { ok: false, error: '原单已有实物，请先查看工位或仓库。' }
  }
  const plan = roomFor(room, space)
  const boundary = roomBoundary(plan)
  const seatId = createNonSecureContextUuid()
  for (const spot of candidates(plan, pattern?.desk.kindId ?? 'desk')) {
    const desk = { ...spot, ...pattern?.desk, origin }
    const chair: Piece = {
      instanceId: seatId,
      parentId: desk.instanceId,
      kindId: 'chair',
      ...pattern?.seat,
      x: desk.x + (pattern?.dx ?? 0),
      y: desk.y + (pattern?.dy ?? -10),
      personId,
      sessionId,
      origin
    }
    if (!table(desk) || !isChair(chair)) {
      return { ok: false, error: '请核对原桌和配对的工作椅。' }
    }
    if (
      checkFootprint(desk, plan.pieces, boundary) ||
      checkFootprint(chair, [...plan.pieces, desk], boundary)
    ) {
      continue
    }
    const edits: SpaceEdit[] = [
      { type: 'put', room, piece: desk },
      { type: 'put', room, piece: chair }
    ]
    const next = previewSpace(edits, space)
    if (next.ok) {
      return { ...next, edits, desk, chair }
    }
    if (personId && plan.pieces.some((p) => p.personId === personId)) {
      return { ok: false, error: '这名同事在本房间已有工位。' }
    }
  }
  return { ok: false, error: '找不到同时能放桌椅、能从门口走到的空位。' }
}
