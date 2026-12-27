import { savePosition, step, type Actor } from './cast'
import { distance } from './floor'
import type { Room } from './room'
import type { Foot, PlayPerson, PlayRoomProps } from './types'

export const staffSpeed = 17

// On group entry, match the doorway order to the chair approaches. Giving the
// first free point to the next roster entry sends staff across each other's paths.
// Reserve the centre for the player. The odd extra lane goes on the busier side.
export function arrivalLanes(room: Room, incoming: ReadonlyMap<string, PlayPerson>) {
  if (room.quiet || room.layout.chair || incoming.size < 2) {
    return
  }
  const [x, y] = room.floor.spawn
  const arrivals: { id: string; angle: number }[] = []
  for (const { id, visitor, seatId, visit } of incoming.values()) {
    if (!visitor && seatId && visit && !room.people.has(id)) {
      arrivals.push({ id, angle: Math.atan2(visit[0] - x, Math.max(1, y - visit[1])) })
    }
  }
  if (arrivals.length < 2) {
    return
  }
  arrivals.sort((a, b) => a.angle - b.angle)
  const half = Math.floor(arrivals.length / 2)
  const left = arrivals.filter((a) => a.angle < 0).length > half ? arrivals.length - half : half
  // About one ordinary .yp-hit width per lane on the 3:2 floor. Keep a
  // larger group near the entrance; place() resolves furniture and the player.
  const pitch = Math.min(9, 27 / Math.max(left, arrivals.length - left))
  const lanes = new Map<string, Foot>()
  for (const [i, person] of arrivals.entries()) {
    const lane = i < left ? i - left : i - left + 1
    lanes.set(person.id, [x + lane * pitch, y - 2 * Math.min(3, Math.abs(lane))])
  }
  return lanes
}

export function entryFoot(room: Room, occupied: readonly Foot[], lane?: Foot): Foot {
  const taken = [room.boss.foot, ...occupied]
  if (!lane) {
    return room.floor.place(room.floor.spawn, taken, 7)
  }
  taken.push(room.floor.spawn)
  const destination = room.boss.path.at(-1)
  if (destination) {
    taken.push(destination)
  }
  return room.floor.place(lane, taken, 13, 0.74, true)
}

type Trip = {
  seat: string
  desk: Foot
  foot: Foot
  path: Foot[]
  flipped: boolean
  revision?: number
  at: number
}

// Only physical positions survive a scene replacement in this window. The new roster
// supplies all data and activities. A different profile, owner or chair always starts fresh.
const rooms = new Map<string, Map<string, Trip>>()
const covered = new WeakMap<Foot[], number>()

function assigned(actor: Actor) {
  return !actor.visitor && actor.person?.visit && actor.person.seatId
}

export function rememberRoom(room: Room, props: PlayRoomProps, leaving: boolean) {
  const { positionId, rehearsal } = props
  if (rehearsal || positionId === null) {
    return
  }
  const kind = room.action?.kind
  if (kind && kind !== 'entry' && kind !== 'exit') {
    savePosition(positionId ?? room.id, room.boss)
  }
  if (!leaving || !positionId) {
    return
  }
  const seats = new Map<string, Trip>()
  const now = performance.now()
  for (const [id, actor] of room.people) {
    const seat = assigned(actor)
    const { path, foot, desk, flipped } = actor
    if (seat && distance(path.at(-1) ?? foot, desk) < 0.01) {
      seats.set(id, {
        seat,
        desk,
        foot,
        path: path.slice(),
        flipped,
        revision: room.space?.revision,
        at: covered.get(path) ?? now
      })
    }
  }
  rooms.delete(positionId)
  if (seats.size) {
    rooms.set(positionId, seats)
    if (rooms.size > 128) {
      rooms.delete(rooms.keys().next().value!)
    }
  }
}

export function syncSeats(room: Room, props: PlayRoomProps, entering: boolean) {
  const key = entering && !props.rehearsal && props.positionId
  const seats = key ? rooms.get(key) : undefined
  if (key) {
    rooms.delete(key)
  }
  const now = performance.now()
  for (const [id, actor] of room.people) {
    const seat = assigned(actor)
    if (!seat || room.quiet || room.target === id || actor.returning) {
      continue
    }
    const saved = seats?.get(id)
    if (
      saved?.seat === seat &&
      distance(saved.desk, actor.desk) < 0.01 &&
      (!saved.path.length || saved.revision === room.space?.revision)
    ) {
      actor.foot = saved.foot
      actor.flipped = saved.flipped
      actor.path = saved.path
      covered.set(actor.path, saved.at)
    }
    const { path } = actor
    if (!path.length || distance(path.at(-1)!, actor.desk) >= 0.01) {
      continue
    }
    // Phone and lift suspend drawing, not a walk already in progress. Consume only
    // the unseen part of that same route, without ticking conversations or guests.
    const at = covered.get(path)
    if (room.paused) {
      covered.set(path, at ?? now)
    } else if (at !== undefined) {
      covered.delete(path)
      step(actor, (now - at) / 1000, staffSpeed)
    }
  }
}
