import type { Room } from './room'
import { camera } from './blocking'
import { availableSpeech } from './staff'

// Publish immutable UI snapshots on state changes. Foot animation stays on the renderer's clock.
export function screenOf(room: Room) {
  const actors = [room.boss, ...room.people.values()].map((actor) => ({ ...actor }))
  const companion = room.paused && room.key === 'boss' ? availableSpeech(room)[0] : undefined
  const chat = room.chat ? actors.find((a) => a.person?.id === room.chat) : undefined
  // Frame the pair as they stop, so the first line doesn't trigger a second camera move.
  const speaker =
    room.hold !== undefined && room.action?.kind === 'aside'
      ? room.people.get(room.action.id)
      : chat
  return {
    actors,
    paused: room.paused,
    companion: companion ? actors.find((actor) => actor.person?.id === companion) : undefined,
    chat,
    chatFoot: speaker && Math.min(speaker.foot[1], room.boss.foot[1]),
    camera: camera(room),
    action: room.action,
    destination: room.destination,
    exiting: room.action?.kind === 'exit' && room.hold !== undefined,
    holding: room.hold !== undefined,
    fixtures: room.fixtures,
    visitor: !!room.visitor,
    speech: room.speech,
    target: room.target,
    reply: room.reply
  }
}
export type RoomScreen = ReturnType<typeof screenOf>
