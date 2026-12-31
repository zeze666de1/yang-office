import type { RoomLayer } from './module-types'
import { spriteSize, type Actor } from '../play/cast'
import type { Room } from '../play/room'

// A Pixi load can outlive a React render. Bind the resolved snapshot only to this stage.
export const stageLayers = new WeakMap<HTMLElement, readonly RoomLayer[]>()

// Keep the feet and desk depth intact. Only soften props across a speaker's upper body.
function blocksView(layer: RoomLayer, actor: Actor) {
  const [x, y] = actor.foot
  const size = spriteSize(actor)
  return (
    layer.depth > y &&
    x + size * 0.15 > layer.x &&
    x - size * 0.15 < layer.x + layer.width &&
    y - size * 0.45 > layer.y &&
    y - size * 0.96 < layer.y + layer.height
  )
}

export function propOpacity(layer: RoomLayer, room: Room) {
  const other = room.chat && room.people.get(room.chat)
  return other && (blocksView(layer, other) || blocksView(layer, room.boss)) ? 0.18 : 1
}

// Some tall props can cover the visitor’s face at their near edge.
// Resolve that short overlap without changing the feet, the seat or the prop.
export function actorDepth(host: HTMLElement, room: Room, actor: Actor) {
  const y = actor.foot[1]
  if (actor !== room.boss || !room.space) {
    return y
  }
  for (const layer of stageLayers.get(host) ?? []) {
    if (layer.depth <= y || layer.depth - y > layer.height / 2 || !blocksView(layer, actor)) {
      continue
    }
    const piece = room.space.plan.pieces.find((p) => p.instanceId === layer.id)
    if (
      piece?.kindId === 'easel' ||
      piece?.kindId === 'globe' ||
      (piece?.kindId === 'arm' && room.space.plan.key === 'director-production') ||
      (piece?.kindId === 'mail' && piece.parentId)
    ) {
      return layer.depth
    }
  }
  return y
}
