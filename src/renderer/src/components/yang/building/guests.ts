import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { OfficeRequest } from '../chat/inbox-store'
import type { OfficePerson } from '../company/roster'
import type { PlayPerson } from '../play/types'
import { stateOf } from '../scene/layout'
import type { Place } from './places'

export function roomNotice(
  person: OfficePerson,
  requests: readonly Pick<OfficeRequest, 'id' | 'botId' | 'kind'>[],
  deliveries: readonly Pick<Delivery, 'id' | 'person' | 'recorded' | 'filename'>[],
  seen: number,
  opened: readonly string[]
): Pick<PlayPerson, 'bubble' | 'handoff'> {
  const request = requests.find((r) => r.botId === person.id)
  const letter = request?.id ?? person.followUpId
  if (letter) {
    return {
      handoff: { kind: 'request', id: letter },
      bubble:
        request?.kind === 'approval'
          ? '这儿想请你确认'
          : request
            ? '有个问题想问你'
            : '群里那件事，等你拿个主意'
    }
  }
  const file = deliveries.find(
    (d) => d.person === person.id && d.recorded > seen && !opened.includes(d.id)
  )
  return file
    ? { handoff: { kind: 'delivery', id: file.id }, bubble: `交件 · ${file.filename}` }
    : { bubble: person.bubble }
}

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
  if (place.departmentId || place.projectId || place.id.startsWith('office/')) {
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
