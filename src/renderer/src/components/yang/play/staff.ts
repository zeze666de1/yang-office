import type { Room } from './room'
import type { Foot, PlayPerson } from './types'
import { stateOf } from '../scene/layout'
import { distance } from './floor'
import { aside, avatarOf, canRest, finish, makeActor, move, step, type Actor } from './cast'

export function occupied(room: Room, except?: Actor) {
  return [...room.people.values()]
    .filter((actor) => actor !== except && actor.visitor !== 'leave')
    .flatMap((actor) => (actor.path.length ? [actor.foot, actor.path.at(-1)!] : [actor.foot]))
}

export function availableSpeech(room: Room) {
  const cast = [...room.people.values()]
  if (
    cast.some(
      ({ person }) =>
        person?.bubble?.trim() ||
        (person && stateOf(person.status) === 'blocked' && person.status !== 'paused')
    )
  ) {
    return []
  }
  return cast.flatMap(({ person, visitor }) =>
    person && (!visitor || visitor === 'present') && !room.muted(person.id) && aside(person)
      ? [person.id]
      : []
  )
}

// The name and action together occupy up to 13.5% of the 3:2 room width.
// Preserve the desk's exact choreography where a counter supplied a standing spot.
const badgeGap = 22

function seat(room: Room, person: PlayPerson, order: number, except?: Actor) {
  if (room.layout.chair && order === 0 && !person.visitor) {
    return room.layout.chair
  }
  const anchors = room.layout.interactions
  const chair = anchors.find((s) => s.id === 'sofa')
  const reception: Foot[] = [chair?.stand ?? [75, 52], [21, 51], [37, 51], [30, 74], [70, 74]]
  const base = person.stand ??
    (person.visitor ? reception[order % reception.length] : undefined) ??
    anchors[order % anchors.length]?.stand ?? [50, 52]
  const preferred: Foot = person.stand ?? [base[0] + (base[0] > 50 ? -4 : 4), base[1] + 6]
  return room.floor.place(
    preferred,
    [
      room.boss.path.at(-1) ?? room.boss.foot,
      room.floor.spawn,
      ...occupied(room, except),
      ...[...room.people.values()].filter((a) => a !== except).map((a) => a.desk)
    ],
    person.stand || !room.people.size ? 16 : badgeGap,
    person.stand || !room.people.size ? 0.64 : 0.74,
    !person.stand
  )
}

function add(room: Room, person: PlayPerson, order: number) {
  const desk = seat(room, person, order)
  const actor = makeActor(desk, person, order)
  actor.since = room.time
  if (person.visitor && !room.quiet) {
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
  } else if (person.visitor) {
    actor.visitor = 'present'
  }
  room.people.set(person.id, actor)
}

function leave(room: Room, id: string, actor: Actor) {
  if (actor.visitor && !room.quiet && !room.paused) {
    if (actor.visitor !== 'leave') {
      actor.visitor = 'leave'
      actor.person = {
        ...actor.person!,
        bubble: undefined,
        activity: undefined,
        equipment: undefined
      }
      move(actor, room.floor.spawn, room.floor)
    }
  } else {
    room.people.delete(id)
  }
}

export function arrange(room: Room, people: readonly PlayPerson[]) {
  const incoming = new Map(people.filter((p) => p.id).map((p) => [p.id, p]))
  for (const [id, actor] of room.people) {
    if (!incoming.has(id)) {
      leave(room, id, actor)
    }
  }
  let index = 0
  for (const [id, person] of incoming) {
    const actor = room.people.get(id)
    if (!actor || actor.visitor === 'leave' || !!actor.visitor !== !!person.visitor) {
      room.people.delete(id)
      add(room, person, index)
    } else {
      const old = actor.person!
      if (
        stateOf(old.status) !== stateOf(person.status) ||
        old.handoff?.id !== person.handoff?.id ||
        old.handoff?.kind !== person.handoff?.kind ||
        old.collaboration !== person.collaboration
      ) {
        actor.since = room.time
      }
      actor.person = person
      actor.avatar = avatarOf(person, actor.avatar)
      const moved = person.stand?.[0] !== old.stand?.[0] || person.stand?.[1] !== old.stand?.[1]
      if (moved) {
        actor.desk = seat(room, person, index, actor)
      }
      if (
        actor.desk !== room.layout.chair &&
        !actor.visitor &&
        (moved || (canRest(old) && !canRest(person)))
      ) {
        actor.returning = true
      }
    }
    index++
  }

  return incoming
}
export function tickPerson(room: Room, id: string, actor: Actor, dt: number) {
  if (
    actor.desk === room.layout.chair ||
    room.target === id ||
    (room.hovered === id && !actor.visitor)
  ) {
    return
  }
  const interrupted = actor.visitor === 'present' && distance(actor.desk, actor.foot) > 1
  if (actor.visitor === 'knock' || interrupted) {
    actor.wait -= dt
    if (actor.wait <= 0) {
      actor.visitor = 'enter'
      returnToDesk(room, actor)
      room.refresh()
    }
    return
  }
  if (actor.returning && !actor.visitor) {
    returnToDesk(room, actor)
  }
  if (actor.path.length) {
    step(actor, dt, actor.visitor ? 35 : 17)
    if (actor.path.length) {
      return
    }
    actor.wait = 4.5 + ((actor.phase + room.time) % 6)
    actor.since = room.time
  }
  if (actor.visitor === 'leave') {
    room.people.delete(id)
    room.refresh()
    return
  }
  if (actor.visitor === 'enter') {
    actor.visitor = 'present'
    actor.flipped = actor.foot[0] > room.boss.foot[0]
    room.refresh()
  }
  if (
    actor.visitor ||
    !actor.person ||
    !canRest(actor.person) ||
    room.speech === id ||
    room.action
  ) {
    return
  }
  actor.wait -= dt
  if (actor.wait > 0) {
    return
  }
  const taken = [room.boss.foot, ...occupied(room, actor)]
  if (room.destination) {
    taken.push(room.destination)
  }
  const home = distance(actor.desk, actor.foot) < 5
  const spots = room.layout.interactions
  const goal = home
    ? spots[(Math.floor(room.time) + actor.avatar) % spots.length]?.stand
    : actor.desk
  const free = room.floor.place(goal ?? room.floor.spawn, taken, badgeGap, 0.74, true)
  move(actor, free, room.floor, taken, badgeGap)
  actor.wait = 5
}

export function settle(room: Room) {
  for (const [id, actor] of room.people) {
    if (actor.visitor === 'leave') {
      room.people.delete(id)
    } else {
      if (actor.visitor && id !== room.target) {
        actor.visitor = 'present'
        actor.foot = actor.desk
      } else if (actor.returning && id !== room.target) {
        returnToDesk(room, actor)
      }
      finish(actor)
    }
  }
}

function returnToDesk(room: Room, actor: Actor) {
  const blocked = [room.boss.foot, ...occupied(room, actor)]
  if (room.destination) {
    blocked.push(room.destination)
  }
  actor.returning = false
  const seat = actor.person?.stand
    ? room.floor.place(actor.desk, blocked, 13, 0.7)
    : room.floor.place(actor.desk, blocked, badgeGap, 0.74, true)
  if (actor.visitor) {
    actor.desk = seat
  }
  move(actor, seat, room.floor, blocked)
}
