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
