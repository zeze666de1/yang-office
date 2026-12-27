import type { RoomFinish, RoomLayer, RoomPiece } from './module-types'
import { edging, facades, lookup, props, surfaces, threshold } from './parts'
import { roomTemplate, themeFor } from './templates'

export type { PieceSize, RoomFinish, RoomLayer, RoomPiece, RoomTemplate } from './module-types'
export { floorStyles, wallStyles, pieceKinds, pieceSize } from './parts'
export { roomTemplate }

type ImageFrame = Pick<RoomLayer, 'url' | 'sheet' | 'rect'>

function layer(
  id: string,
  { url, sheet, rect }: ImageFrame,
  x: number,
  y: number,
  width: number,
  height: number,
  depth: number
): RoomLayer {
  return { id, url, sheet, rect, x, y, width, height, depth }
}

function pieceLayer(p: RoomPiece, byId: Map<string, RoomPiece>): RoomLayer {
  const frame = lookup(props, p.kindId, props.cabinet)
  const width = p.width ?? frame.width
  const height = p.height ?? frame.height
  const parent = p.parentId ? byId.get(p.parentId) : undefined
  let depth = p.y
  if (frame.mount === 'rug' || frame.mount === 'wall') {
    depth = -100 + p.y / 2
  } else if (frame.mount === 'table' && parent) {
    depth = (parent.depth ?? parent.y) + 0.02
  } else if (p.kindId === 'chair' || p.kindId.endsWith('-chair')) {
    // The assigned actor stands at the centre of the chair's footprint.
    depth -= Math.max(3.5, height * 0.36) / 2 + 0.02
  }
  const result = layer(
    p.instanceId,
    frame,
    p.x - width / 2,
    p.y - height,
    width,
    height,
    p.depth ?? depth
  )
  if (frame.mount === 'floor') {
    result.shadow = true
  }
  if (p.flipX) {
    result.flipX = true
  }
  return result
}

export function roomLayers(key: string, finish?: RoomFinish): RoomLayer[] {
  const [floor, wall] = themeFor(key)
  const surface = lookup(surfaces, finish?.floorStyleId, surfaces[floor])
  const [upright, rail] = lookup(edging, finish?.floorStyleId, edging[floor])
  const facade = lookup(facades, finish?.wallStyleId, facades[wall])
  const pieces = finish?.pieces ?? roomTemplate(key).pieces
  const byId = new Map(pieces.map((p) => [p.instanceId, p]))
  // No desks or drop shadows on the foundation. The threshold is part of the doorway.
  return [
    layer('shell/floor', surface, 0, 18, 100, 82, -105),
    layer('shell/wall', facade, 0, 0, 100, 19, -104),
    layer('shell/left', upright, 0, 18.8, 1.5, 81.2, -103),
    layer('shell/right', upright, 98.5, 18.8, 1.5, 81.2, -103),
    layer('shell/near-left', rail, 0, 97.4, 39.5, 2.6, -102),
    layer('shell/near-right', rail, 60.5, 97.4, 39.5, 2.6, -102),
    layer('shell/step', threshold, 39, 94, 22, 6, -101),
    ...pieces.map((p) => pieceLayer(p, byId))
  ].sort((a, b) => a.depth - b.depth)
}
