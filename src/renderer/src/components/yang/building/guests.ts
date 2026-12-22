import type { OfficePerson } from '../company/roster'
import { stateOf } from '../scene/layout'
import type { Place } from './places'

export function guestIds(
  place: Place,
  people: OfficePerson[],
  attention: Set<string>,
  visitors: string[],
  time: number,
  quiet: boolean
) {
  if (place.seats.length) {
    return place.seats
  }
  if (place.departmentId) {
    return []
  }
  const available = people.filter(
    (p) => stateOf(p.status) !== 'blocked' && stateOf(p.status) !== 'busy'
  )
  const waiting = people
    .filter((p) => attention.has(p.id) || p.followUpId || p.bubble)
    .map((p) => p.id)
  const slot = Math.floor(time / 75_000)
  const free = available[slot % available.length]
  if (place.key === 'boss') {
    const chat = free && !quiet && slot % 3 === 1 ? [free.id] : []
    return [...new Set([...waiting, ...visitors, ...chat])]
  }
  if (place.key === 'lobby') {
    return waiting.length ? waiting : available.slice(0, 2).map((p) => p.id)
  }
  if (place.key === 'tea') {
    return available.slice(0, 4).map((p) => p.id)
  }
  if (place.key === 'delivery') {
    return [...new Set(visitors)]
  }
  if (place.key === 'project') {
    return people
      .filter((p) => stateOf(p.status) === 'busy')
      .slice(0, 4)
      .map((p) => p.id)
  }
  return []
}
