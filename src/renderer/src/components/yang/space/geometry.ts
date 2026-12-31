import { createFloor, cuts, distance, type Floor } from '../play/floor'
import type { Foot } from '../play/types'
import type { RoomPoint } from '../rooms/layouts'
import { pieceKinds, pieceSize, roomLayers, roomTemplate, type RoomLayer } from '../rooms/modules'
import type { Piece, RoomPlan, SpaceLayout } from './types'

type Rect = [number, number, number, number]
export const templateId = (id: string, local: string) => `${encodeURIComponent(id)}#${local}`

export function zoneFor(piece: Piece): Rect {
  const { width, height } = dimensions(piece)
  return [piece.x - width / 2, piece.y - height, width, height]
}

export class LayoutError extends Error {
  constructor(
    message: string,
    readonly instanceId?: string
  ) {
    super(message)
  }
}

export function dimensions(piece: Piece) {
  const size = pieceSize(piece.kindId)
  return { ...size, width: piece.width ?? size.width, height: piece.height ?? size.height }
}
export const table = (p: Piece) => p.kindId === 'desk' || p.kindId === 'table'
export const chair = (p: Piece) => p.kindId === 'chair' || p.kindId.endsWith('-chair')

export function footprint(piece: Piece): Rect {
  const { width, height, mount } = dimensions(piece)
  const w = width * (mount === 'floor' ? 0.83 : 1)
  const h = mount === 'floor' ? Math.max(3.5, height * (table(piece) ? 0.55 : 0.36)) : height
  return [piece.x - w / 2, piece.y - h, w, h]
}

function overlap([x, y, w, h]: Rect, [a, b, c, d]: Rect) {
  return x < a + c && x + w > a && y < b + d && y + h > b
}

export function roomBoundary(plan: RoomPlan) {
  return createFloor(roomTemplate(plan.key).layout)
}

export function checkFootprint(piece: Piece, pieces: Piece[], boundary: Floor) {
  const { width, height, mount } = dimensions(piece)
  const { x, y, instanceId } = piece
  const fail = (message: string) => new LayoutError(message, instanceId)
  if (!pieceKinds.some((entry) => entry.id === piece.kindId)) {
    return fail('找不到这件家具的图样。')
  }
  if (x - width / 2 < 0 || x + width / 2 > 100 || y - height < 0 || y > 100) {
    return fail('物件超出房间边界了。')
  }
  const parent = piece.parentId && pieces.find((p) => p.instanceId === piece.parentId)
  if (piece.parentId && (!parent || !table(parent) || (!chair(piece) && mount !== 'table'))) {
    return fail('请先选好要搭配的桌子。')
  }
  if (mount === 'table') {
    if (
      !parent ||
      Math.abs(parent.x - x) > dimensions(parent).width / 2 ||
      y > parent.y ||
      y < parent.y - dimensions(parent).height
    ) {
      return fail('这件物品要放在桌面上。')
    }
  }
  if (mount === 'wall' && y > 40) {
    return fail('请把挂件放回墙上。')
  }
  const box = footprint(piece)
  const [left, top, w, h] = box
  if (mount === 'floor') {
    if (![left, left + w].every((a) => boundary.inside(a, top) && boundary.inside(a, top + h))) {
      return fail('家具需要完整落在地面上。')
    }
    const [sx, sy] = boundary.spawn
    if (overlap(box, [sx - 5, sy - 8, 10, 12])) {
      return fail('这里要给门口留出通道。')
    }
  }
  if (
    mount !== 'rug' &&
    pieces.some(
      (other) =>
        other.instanceId !== instanceId &&
        dimensions(other).mount === mount &&
        overlap(box, footprint(other))
    )
  ) {
    return fail('这里已有物件，挪开一点再放。')
  }
  return undefined
}

function point(foot: Foot): RoomPoint {
  return [foot[0], foot[1]]
}

// Pixel Agents layoutSerializer derives stable seats from chair IDs. Like visitSpot,
// visitors target the reachable side of the footprint, never the sitter's own cell.
function approach(piece: Piece, floor: Floor, boxes: Rect[], index: number) {
  const [x, y, w, h] = boxes[index]
  const center: RoomPoint = [x + w / 2, y + h / 2]
  const sides: RoomPoint[] = [
    [center[0], y + h + 3],
    [x + w + 2, center[1]],
    [x - 2, center[1]],
    [center[0], y - 3]
  ]
  if (piece.flipX) {
    sides.reverse()
  }
  for (const side of sides) {
    const near = floor.approach(side, 3.5)
    if (near && boxes.every((box, i) => i === index || !cuts(box, near, center))) {
      return { stand: center, visit: point(near) }
    }
  }
  throw new LayoutError('走不到这件家具旁，请给桌边、椅前留空。', piece.instanceId)
}

const wallRange = 23

// Prefer an approach in front of the piece obscuring the visitor, even when
// the painting or the furniture has moved.
function pictureVisit(
  plan: RoomPlan,
  floor: Floor,
  target: Foot,
  near: Foot,
  taken: readonly Foot[]
): Foot {
  const layers = roomLayers(plan.key, plan)
  // On a 3:2 floor the visitor is at most 21.45 high. Include the coat
  // down to the waist (a quarter of the sprite above the feet), not just the face.
  const halfWidth = 21.45 / 3
  const blocks = (layer: RoomLayer, [x, y]: Foot) =>
    layer.depth > y &&
    overlap([x - 3.25, y - 21, 6.5, 17], [layer.x, layer.y, layer.width, layer.height])
  const obstacle = layers.find((layer) => blocks(layer, near))
  if (!obstacle) {
    return near
  }
  const edge = obstacle.y + obstacle.height
  const columns = [target[0]]
  for (let step = 2; step <= obstacle.width + 2; step += 2) {
    columns.push(target[0] - step, target[0] + step)
  }
  // Keep all front rows ahead of the side approaches. A full aisle can
  // still leave a visible spot beside the blocker, clear of the painting.
  const rows: number[] = []
  for (let y = edge + 3; y <= target[1] + wallRange; y += 3) {
    rows.push(y)
  }
  for (let y = edge; y >= target[1] - wallRange; y -= 2) {
    rows.push(y)
  }
  const sides = columns.filter((x) => x < obstacle.x || x > obstacle.x + obstacle.width)
  for (const y of rows) {
    const front = y > edge
    for (const x of front ? columns : sides) {
      const foot = floor.approach([x, y], 3.5)
      if (
        foot &&
        (front ? foot[1] > edge : Math.abs(foot[0] - target[0]) >= halfWidth) &&
        Math.min(foot[0], 100 - foot[0]) >= halfWidth &&
        distance(target, foot) <= wallRange &&
        // A ground Enter at an identical stand would select the earlier fixture.
        !taken.some((other) => distance(other, foot) === 0) &&
        !layers.some((layer) => blocks(layer, foot))
      ) {
        return foot
      }
    }
  }
  return near
}

export function geometry(plan: RoomPlan, revision: number): SpaceLayout {
  const { pieces, layout: base } = roomTemplate(plan.key)
  const boundary = roomBoundary(plan)
  const hard = plan.pieces.filter((p) => dimensions(p).mount === 'floor')
  for (const p of plan.pieces) {
    const problem = checkFootprint(p, plan.pieces, boundary)
    if (problem) {
      throw problem
    }
  }
  const obstacles = hard.map(footprint)
  const floor = createFloor(base, obstacles)
  const visits = new Map<string, RoomPoint>()
  const seats: SpaceLayout['seats'] = []
  const assigned = new Set<string>()
  for (const [index, piece] of hard.entries()) {
    const { instanceId, personId, sessionId } = piece
    const { stand, visit } = approach(piece, floor, obstacles, index)
    visits.set(instanceId, visit)
    if (chair(piece)) {
      if (personId && assigned.has(personId)) {
        throw new LayoutError('这名同事在本房间已有工位。', instanceId)
      }
      if (personId) {
        assigned.add(personId)
      }
      seats.push({ instanceId, personId, sessionId, stand, visit })
    }
  }
  for (const p of plan.pieces) {
    if (visits.has(p.instanceId)) {
      continue
    }
    const target: Foot = [p.x, Math.max(p.y, 38)]
    let near = (p.parentId && visits.get(p.parentId)) || floor.approach(target, wallRange)
    if (!near) {
      throw new LayoutError('挂件或地面物品旁没有可达位置。', p.instanceId)
    }
    if (plan.key === 'director-knowledge' && p.kindId === 'picture') {
      near = pictureVisit(plan, floor, target, near, [...visits.values()])
    }
    visits.set(p.instanceId, point(near))
  }
  // Resolve against the original template, then follow the instance, never a similar desk.
  const anchors = new Map<string, string>()
  const interactions = base.interactions.flatMap((spot) => {
    const source = pieces.find((p) => zoneFor(p).every((n, i) => spot.zone[i] === n))
    if (!source) {
      return []
    }
    const id = templateId(plan.id, source.instanceId)
    const piece = plan.pieces.find((p) => p.instanceId === id)
    const stand = visits.get(id)
    if (!piece || !stand) {
      return []
    }
    anchors.set(id, spot.id)
    return [{ ...spot, stand, zone: zoneFor(piece) }]
  })
  const layout = { ...base, chair: undefined, foreground: [], interactions }
  return { plan, revision, layout, obstacles, seats, visits, anchors }
}
