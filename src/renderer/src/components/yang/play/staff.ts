import type { Room } from './room'
import type { Foot, PlayPerson } from './types'
import { stateOf } from '../scene/layout'
import { distance } from './floor'
import { arrivalLanes, entryFoot, staffSpeed } from './seat-travel'
import { badgeGap, depart, guestSofa, isSofaSeated, leave, waitSpot, welcome } from './reception'
import { aside, avatarOf, canRest, finish, makeActor, move, step, stop, type Actor } from './cast'
import type { Fixture } from './furniture'

export function occupied(room: Room, except?: Actor) {
  return [...room.people.values()]
    .filter((actor) => actor !== except && actor.visitor !== 'leave')
    .flatMap((actor) => (actor.path.length ? [actor.foot, actor.path.at(-1)!] : [actor.foot]))
}

// The chair approach is the sitter's last step, too close for a second character.
function offsetSeatVisit(room: Room, target: Foot, chairId?: string): Foot {
  for (const { person } of room.people.values()) {
    const visit = person?.seatId && (!chairId || person.seatId === chairId) && person.visit
    if (visit && distance(target, visit) < 0.01) {
      return room.floor.beside(visit, room.boss.foot, occupied(room), 14)
    }
  }
  return target
}

export function itemSpot(room: Room, item: Fixture) {
  if (item.piece?.kindId === 'sofa') {
    for (const actor of room.people.values()) {
      if (actor.sofa?.id === item.piece.instanceId && isSofaSeated(actor)) {
        return meetingSpot(room, actor)
      }
    }
  }
  const anchor = item.piece && room.space?.anchors.get(item.piece.instanceId)
  const projectBoard = room.key === 'project' && anchor === 'board'
  return item.piece && !projectBoard
    ? offsetSeatVisit(room, item.stand, item.piece.instanceId)
    : room.floor.place(item.stand, occupied(room), 9)
}

export function meetAt(room: Room, actor: Actor) {
  if (actor.visitor === 'knock' || actor.visitor === 'enter') {
    actor.visitor = 'present'
  }
  if (actor.person?.seatId && actor.path.length) {
    actor.returning = true
  }
  stop(actor)
  actor.wait = 4
  return meetingSpot(room, actor)
}

export function meetingSpot(room: Room, actor: Actor) {
  if (actor.sofa && isSofaSeated(actor)) {
    return room.floor.beside(actor.sofa.visit, room.boss.foot, occupied(room, actor), 14)
  }
  if (actor.person?.visit && distance(actor.foot, actor.desk) < 1) {
    return offsetSeatVisit(room, actor.person.visit)
  }
  if (actor.desk === room.layout.chair) {
    return room.layout.interactions[0].stand
  }
  return room.floor.beside(
    actor.foot,
    room.boss.foot,
    occupied(room, actor),
    actor.person?.fairy ? 11 : 14
  )
}

export function availableSpeech(room: Room) {
  const cast = [...room.people.values()]
  if (
    cast.some(
      ({ person }) =>
        person?.bubble?.trim() ||
        person?.handoff ||
        (person && stateOf(person.status) === 'blocked' && person.status !== 'paused')
    )
  ) {
    return []
  }
  // Fixed rehearsal marks stay scripted. A seated colleague can talk without leaving the desk.
  return cast.flatMap(({ person, visitor, returning, path, foot, desk }) =>
    person &&
    (!person.stand ||
      room.quiet ||
      (person.seatId && !visitor && !returning && !path.length && distance(foot, desk) < 0.01)) &&
    (!visitor || visitor === 'present') &&
    !room.muted(person.id) &&
    aside(person)
      ? [person.id]
      : []
  )
}

// Preserve the desk's exact choreography where a counter supplied a standing spot.
function seat(room: Room, person: PlayPerson, order: number, except?: Actor) {
  if (person.seatId && person.stand) {
    return person.stand
  }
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
  const taken = [
    room.boss.path.at(-1) ?? room.boss.foot,
    room.floor.spawn,
    ...occupied(room, except),
    ...[...room.people.values()].filter((a) => a !== except).map((a) => a.desk)
  ]
  const at =
    person.stand || !room.people.size
      ? room.floor.place(preferred, taken, 16, 0.64, !person.stand)
      : room.floor.place(preferred, taken, badgeGap, 0.74, true)
  return except?.sofa ? at : waitSpot(room, person, at, taken)
}

function add(room: Room, person: PlayPerson, order: number, lane?: Foot) {
  const seatAt = guestSofa(room, person)
  const actor = makeActor(seatAt?.foot ?? seat(room, person, order), person, order)
  actor.since = room.time
  if (person.visitor) {
    actor.sofa = seatAt?.sofa
    welcome(room, actor)
  } else if (person.seatId && person.visit && !room.quiet) {
    actor.foot = entryFoot(room, occupied(room), lane)
    returnToDesk(room, actor)
  }
  room.people.set(person.id, actor)
}

export function arrange(room: Room, people: readonly PlayPerson[]) {
  const incoming = new Map(people.filter((p) => p.id).map((p) => [p.id, p]))
  for (const [id, actor] of room.people) {
    if (!incoming.has(id)) {
      leave(room, id, actor, occupied(room, actor))
    }
  }
  const lanes = arrivalLanes(room, incoming)
  let index = 0
  for (const [id, person] of incoming) {
    const actor = room.people.get(id)
    // A rotation can pick the same colleague as soon as a request clears.
    // Keep walking out unless the visitor has another reason to call.
    if (actor?.visitor === 'leave' && person.visitor && !person.handoff && !person.bubble?.trim()) {
      continue
    }
    if (!actor || actor.visitor === 'leave' || !!actor.visitor !== !!person.visitor) {
      room.people.delete(id)
      add(room, person, index, lanes?.get(id))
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
      const moved =
        person.seatId !== old.seatId ||
        person.stand?.[0] !== old.stand?.[0] ||
        person.stand?.[1] !== old.stand?.[1]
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

  // Older rooms remember the chair approach after a conversation.
  if (room.action?.kind === 'entry' && !room.boss.path.length) {
    room.boss.foot = offsetSeatVisit(room, room.boss.foot)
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
  const interrupted =
    actor.visitor === 'present' && distance(actor.desk, actor.foot) > (actor.sofa ? 0.01 : 1)
  if (actor.visitPose === 'rise') {
    if (room.time - actor.since < 0.36) {
      return
    }
    depart(room, actor, occupied(room, actor))
  }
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
    step(actor, dt, actor.visitor ? 35 : staffSpeed)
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
  if (!home && actor.person.seatId) {
    returnToDesk(room, actor)
    return
  }
  const spots = room.layout.interactions
  const goal = home
    ? spots[(Math.floor(room.time) + actor.avatar) % spots.length]?.stand
    : actor.desk
  const free = room.floor.place(goal ?? room.floor.spawn, taken, badgeGap, 0.74, true)
  const visit = actor.person.visit
  if (home && visit) {
    const walk = room.floor.route(visit, free, taken, badgeGap, true)
    if (walk.length) {
      actor.path = [visit, ...walk]
    }
  } else {
    move(actor, free, room.floor, taken, badgeGap)
  }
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
        actor.flipped = actor.foot[0] > room.boss.foot[0]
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
  const visit = actor.sofa?.visit ?? (actor.person?.seatId && actor.person.visit)
  if (visit) {
    // Only the assigned sitter may take the last step onto the furniture.
    move(actor, visit, room.floor, blocked)
    actor.path.push(actor.desk)
    return
  }
  let seat = actor.person?.stand
    ? room.floor.place(actor.desk, blocked, 13, 0.7)
    : room.floor.place(actor.desk, blocked, badgeGap, 0.74, true)
  if (actor.visitor) {
    seat = waitSpot(room, actor.person, seat, blocked)
    actor.desk = seat
  }
  move(actor, seat, room.floor, blocked)
}
