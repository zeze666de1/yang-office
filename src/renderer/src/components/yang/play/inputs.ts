import type { PlayRoomProps, PlayItem, PlayPerson } from './types'
import type { Room } from './room'
import { lookKey } from '../expressions/catalogue'

const consumed = new Map<string, string | number>()

export function applyFocus(room: Room, focus: PlayRoomProps['focus']) {
  if (!focus || consumed.get(room.id) === focus.token) {
    return
  }
  if (focus.personId && room.people.has(focus.personId)) {
    consumed.set(room.id, focus.token)
    room.meet(focus.personId)
  } else if (focus.itemId && room.fixtures.some((s) => s.id === focus.itemId)) {
    consumed.set(room.id, focus.token)
    room.use(focus.itemId)
  }
}

// The surrounding office receives frequent progress updates. Compare only data actually used
// by the room. Keep callbacks fresh even when there is nothing to redraw.
function samePoint(a?: readonly number[], b?: readonly number[]) {
  return a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]))
}

export function movedItem(room: Room) {
  const action = room.action
  if (action?.kind !== 'item') {
    return undefined
  }
  const spot = room.fixtures.find((s) => s.id === action.id)
  return spot && !samePoint(action.stand, spot.stand) ? spot : undefined
}

function person(a: PlayPerson, b: PlayPerson) {
  return (
    a === b ||
    (a.id === b.id &&
      a.name === b.name &&
      a.badgeNumber === b.badgeNumber &&
      a.department === b.department &&
      a.status === b.status &&
      a.bubble === b.bubble &&
      a.trait === b.trait &&
      a.position === b.position &&
      a.mood === b.mood &&
      a.aside === b.aside &&
      a.avatar === b.avatar &&
      a.uniform?.role === b.uniform?.role &&
      lookKey(a.uniform?.parts) === lookKey(b.uniform?.parts) &&
      a.uniform?.maintenance === b.uniform?.maintenance &&
      a.uniform?.hue === b.uniform?.hue &&
      a.uniform?.duty === b.uniform?.duty &&
      a.fairy === b.fairy &&
      a.visitor === b.visitor &&
      a.accessory === b.accessory &&
      a.equipment === b.equipment &&
      a.activity === b.activity &&
      a.collaboration === b.collaboration &&
      a.handoff?.id === b.handoff?.id &&
      a.handoff?.kind === b.handoff?.kind &&
      a.seatId === b.seatId &&
      samePoint(a.visit, b.visit) &&
      samePoint(a.stand, b.stand))
  )
}

function item(a: PlayItem, b: PlayItem) {
  return (
    a === b ||
    (a.id === b.id &&
      a.kind === b.kind &&
      a.label === b.label &&
      a.anchor === b.anchor &&
      a.count === b.count &&
      a.image === b.image &&
      samePoint(a.stand, b.stand) &&
      samePoint(a.zone, b.zone))
  )
}

function sameRows<T>(a: readonly T[] = [], b: readonly T[] = [], equal: (x: T, y: T) => boolean) {
  return a === b || (a.length === b.length && a.every((x, i) => equal(x, b[i])))
}

export function sameScene(a: PlayRoomProps, b: PlayRoomProps) {
  return (
    a === b ||
    (a.paused === b.paused &&
      a.rehearsal === b.rehearsal &&
      a.focus?.token === b.focus?.token &&
      a.focus?.personId === b.focus?.personId &&
      a.focus?.itemId === b.focus?.itemId &&
      sameRows(a.people, b.people, person) &&
      sameRows(a.items, b.items, item))
  )
}
