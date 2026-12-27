import type { Room } from './room'
import type { Foot, PlayPerson } from './types'
import { move, type Actor } from './cast'
import { distance } from './floor'
import type { Fixture } from './furniture'

// The name and action together occupy up to 13.5% of the 3:2 room width.
export const badgeGap = 22

// The flag's cloth extends beyond its footprint. Keep both hands and the envelope in view.
const guestHeight = 20
const handReach = Math.ceil(guestHeight / 3)

function coversGuest({ piece, zone: [left, top, w, h] }: Fixture, [x, y]: Foot) {
  return (
    piece &&
    (piece.depth ?? piece.y) > y &&
    x + handReach > left &&
    x - handReach < left + w &&
    y > top &&
    y - guestHeight < top + h
  )
}

export function waitSpot(
  room: Room,
  person: PlayPerson | undefined,
  at: Foot,
  taken: readonly Foot[]
) {
  if (room.key !== 'boss' || !person?.visitor || person.stand || person.seatId) {
    return at
  }
  const flag = room.fixtures.find((f) => f.piece?.kindId === 'flag' && coversGuest(f, at))
  if (!flag) {
    return at
  }
  const [left, , width] = flag.zone
  const offset = handReach + 1
  const sides = [left - offset, left + width + offset]
  if (left + width / 2 > 50) {
    sides.reverse()
  }
  for (const x of sides) {
    const target: Foot = [x, at[1]]
    const foot = room.floor.place(target, taken, badgeGap, 0.74, true)
    if (
      distance(foot, target) < 3 &&
      Math.min(foot[0], 100 - foot[0]) >= badgeGap / 2 &&
      distance(foot, room.boss.foot) >= badgeGap &&
      taken.every((other) => distance(foot, other) >= badgeGap) &&
      !room.fixtures.some((f) => coversGuest(f, foot))
    ) {
      return foot
    }
  }
  return at
}

export function isSofaSeated(actor: Actor) {
  return (
    !!actor.sofa &&
    actor.visitor === 'present' &&
    !actor.path.length &&
    distance(actor.foot, actor.desk) < 0.01
  )
}

// A couch belongs to this layout revision. Its front edge is also its draw depth.
// Reserve one cushion per instance, without creating a staff seat or a directory entry.
export function guestSofa(room: Room, person: PlayPerson) {
  if (!person.visitor || person.stand || person.seatId) {
    return
  }
  const others = [...room.people.values()]
  for (const { piece, stand } of room.fixtures) {
    if (!piece || piece.kindId !== 'sofa') {
      continue
    }
    const { x, y, instanceId } = piece
    const foot: Foot = [x, y]
    if (
      others.some((a) => a.sofa?.id === instanceId || distance(foot, a.desk) < 16) ||
      distance(foot, room.boss.path.at(-1) ?? room.boss.foot) < 13
    ) {
      continue
    }
    // A rotated piece may offer a route to its back. Never step through the backrest.
    const visit =
      stand[1] > y && distance(stand, foot) <= 5 ? stand : room.floor.approach([x, y + 2], 1.9)
    if (visit && visit[1] > y && room.floor.inside((visit[0] + x) / 2, (visit[1] + y) / 2)) {
      return { foot, sofa: { id: instanceId, visit } }
    }
  }
  return undefined
}

export function welcome(room: Room, actor: Actor) {
  if (room.quiet) {
    actor.visitor = 'present'
    actor.flipped = actor.foot[0] > room.boss.foot[0]
    return
  }
  const waiting = [...room.people.values()].filter(
    (a) => a.visitor === 'knock' || a.visitor === 'enter'
  )
  const entry = room.floor.spawn
  const offset = [12, -12, 0, -24, 24][waiting.length % 5]
  const doorway: Foot = [entry[0] + (offset || 7), entry[1] - (offset ? 2 : 31)]
  actor.foot = room.floor.place(
    doorway,
    [room.boss.foot, room.boss.path.at(-1) ?? room.boss.foot, ...waiting.map((a) => a.foot)],
    17
  )
  actor.visitor = 'knock'
  actor.wait = 0.85 + waiting.length * 0.58
}

export function guestPose(room: Room, actor: Actor): Actor['visitPose'] {
  if (actor.visitor === 'leave') {
    return actor.visitPose
  }
  if (!isSofaSeated(actor)) {
    return undefined
  }
  if (!actor.person?.handoff) {
    return 'sit'
  }
  if (
    room.action?.kind === 'handoff' &&
    room.target === actor.person.id &&
    room.hold !== undefined
  ) {
    return 'give'
  }
  return !room.quiet && room.time - actor.since < 0.42 ? 'sit' : 'ready'
}

export function depart(room: Room, actor: Actor, others: Foot[]) {
  actor.visitPose = undefined
  const avoid = [room.boss.foot, ...others]
  const visit = actor.sofa?.visit
  if (visit && distance(actor.foot, actor.desk) <= distance(visit, actor.desk)) {
    actor.path = [visit, ...room.floor.route(visit, room.floor.spawn, avoid)]
    actor.walking = 0
  } else {
    move(actor, room.floor.spawn, room.floor, avoid)
  }
}

export function leave(room: Room, id: string, actor: Actor, others: Foot[]) {
  if (!actor.visitor || room.quiet) {
    room.people.delete(id)
  } else if (actor.visitor !== 'leave') {
    // The phone can resolve a handoff while the room is paused. Resume the walk on close.
    actor.visitPose = isSofaSeated(actor) ? 'rise' : undefined
    actor.since = room.time
    actor.visitor = 'leave'
    actor.person = {
      ...actor.person!,
      bubble: undefined,
      handoff: undefined,
      activity: undefined,
      equipment: undefined
    }
    if (!actor.visitPose) {
      depart(room, actor, others)
    }
  }
}
