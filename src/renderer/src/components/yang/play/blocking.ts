import { stateOf } from '../scene/layout'
import { distance } from './floor'
import { guestPose } from './reception'
import type { Room } from './room'
import type { Foot, PlayPerson } from './types'
import type { Actor } from './cast'

export type Action =
  | { kind: 'walk' | 'entry' | 'exit' }
  | { kind: 'talk' | 'aside'; id: string }
  | { kind: 'item'; id: string; stand: Foot }
  | { kind: 'handoff'; id: string; record: NonNullable<PlayPerson['handoff']> }

// A throttled window can paint only once per second. Count that time on a continuing
// action, but never charge a new click for time that passed before it.
export function tickFrame(room: Room, elapsed: number, previous: Action | undefined) {
  const action = room.action
  room.tick(Math.min(elapsed, action && action === previous ? 1 : 0.1))
  return action
}

export function stillHere(action: Action, person?: PlayPerson) {
  if (action.kind !== 'handoff') {
    return !!person
  }
  return (
    !!person?.bubble?.trim() &&
    person.handoff?.id === action.record.id &&
    person.handoff.kind === action.record.kind
  )
}

export function nearPerson(room: Room, actor: Actor) {
  const { boss } = room
  boss.flipped = boss.foot[0] > actor.foot[0]
  actor.flipped = !boss.flipped
}

export function arrive(room: Room, action: Action) {
  const { boss } = room
  if (action.kind === 'exit') {
    return 0.28
  }
  if (action.kind === 'item') {
    const item = room.fixtures.find((spot) => spot.id === action.id)
    if (item) {
      const [x, , width] = item.zone
      boss.flipped = boss.foot[0] > x + width / 2
      return 0.32
    }
  } else if ('id' in action) {
    const actor = room.people.get(action.id)
    if (actor) {
      nearPerson(room, actor)
      return action.kind === 'handoff' ? 0.79 : 0.52
    }
  }
  return 0
}

export function camera(room: Room) {
  const { action, boss } = room
  if (!room.quiet && (room.hold !== undefined || room.chat)) {
    const actor = room.target && room.people.get(room.target)
    if (actor) {
      return {
        x: (boss.foot[0] + actor.foot[0]) / 2,
        y: (boss.foot[1] + actor.foot[1]) / 2 - 8,
        zoom: 1.52
      }
    }
    if (action?.kind === 'item') {
      return { x: boss.foot[0], y: boss.foot[1] - 10, zoom: 1.1 }
    }
    if (action?.kind === 'exit') {
      return { x: boss.foot[0], y: boss.foot[1], zoom: 1.18 }
    }
  }
  return { x: 50, y: 50, zoom: 1 }
}

// Use the three art frames for a brief action with a quiet pause between movements.
// They never change the office status, advance work or acknowledge a delivery.
function gesture(elapsed: number, pace = 1) {
  const t = elapsed / pace
  return t < 0 || t >= 1.39 ? undefined : t < 0.45 ? 0 : t < 0.71 ? 1 : 2
}

// An available file stays clickable while its author works on the next turn.
export function working(a: Actor) {
  return (
    !a.path.length &&
    !a.visitor &&
    a.person?.handoff?.kind !== 'request' &&
    stateOf(a.person?.status) === 'busy'
  )
}

function workTogether(room: Room) {
  const members = [...room.people.values()].filter((a) => working(a) && a.person?.collaboration)
  if (members.length < 2) {
    return
  }
  // Pair only people actively working on the same project. Stagger a short look and reply.
  for (const actor of members) {
    if (actor.partner) {
      continue
    }
    const other = members
      .filter(
        (b) => b !== actor && !b.partner && actor.person?.collaboration === b.person?.collaboration
      )
      .sort((a, b) => distance(actor.foot, a.foot) - distance(actor.foot, b.foot))[0]
    if (
      !other ||
      distance(actor.foot, other.foot) > 64 ||
      Math.abs(actor.foot[0] - other.foot[0]) < 5
    ) {
      continue
    }
    const t = (room.time - Math.max(actor.since, other.since)) % 14
    if (t >= 6.5 && t < 9.4) {
      actor.partner = other
      other.partner = actor
      actor.gesture = gesture(t - 6.5)
      other.gesture = gesture(t - 7.8)
    }
  }
}

export function choreograph(room: Room) {
  const { hold, action, boss } = room
  const at = hold === undefined ? 0 : room.time - hold
  const receiving = hold !== undefined && action?.kind === 'handoff'
  boss.gesture =
    hold !== undefined && (receiving || action?.kind === 'item')
      ? receiving
        ? at < 0.32
          ? 0
          : 1
        : gesture(at, 0.24)
      : undefined
  for (const [id, actor] of room.people) {
    actor.partner = undefined
    actor.gesture = undefined
    actor.visitPose = guestPose(room, actor)
    if (id === room.target) {
      if (
        receiving &&
        action.record.kind === 'delivery' &&
        ['idle', 'busy'].includes(stateOf(actor.person?.status))
      ) {
        actor.gesture = gesture(at, 0.59)
      }
      continue
    }
    if (working(actor)) {
      const age = room.time - actor.since
      const rhythm = 3.2 + (actor.avatar % 4) * 0.68
      actor.gesture = room.quiet ? 1 : gesture((age - actor.phase * 0.06) % rhythm)
    }
  }
  if (!room.quiet && !room.action && !room.chat) {
    workTogether(room)
  }
}

export function facing(actor: Actor) {
  return actor.partner ? actor.partner.foot[0] < actor.foot[0] : actor.flipped
}
