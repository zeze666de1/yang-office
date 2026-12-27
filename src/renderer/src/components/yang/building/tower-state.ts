import type { OfficeRequest } from '../chat/inbox-store'
import { badgeName } from '../company/badges'
import type { RoomSignal } from '../chat/room-signals'
import type { OfficePerson } from '../company/roster'
import type { Growth } from '../growth/profile'
import { canBanter, voice } from '../life/stories'
import { stateOf } from '../scene/layout'
import { statusNames } from '../scene/floor'
import type { Place } from './places'

export type TowerPerson = {
  person: OfficePerson
  growth?: Growth
  status: string
  busy: boolean
  fairy: boolean
  waiting: boolean
}

export type RoomView = {
  people: TowerPerson[]
  busy: number
  fairies: number
  headline: string
}

export type TowerView = {
  rooms: ReadonlyMap<string, RoomView>
  fairies: number
  busy: number
  people: number
  murmur?: { room: string; person: string; text: string }
}

type Snapshot = {
  people: OfficePerson[]
  current: Place
  places: Place[]
  seats: string[]
  growth: ReadonlyMap<string, Growth>
  signals: readonly RoomSignal[]
  requests: readonly OfficeRequest[]
  fresh: ReadonlySet<string>
  muted: (id: string) => boolean
  time: number
  calm: boolean
}

export function readResident(
  person: OfficePerson,
  growth: Growth | undefined,
  request: OfficeRequest | undefined,
  task: string | undefined,
  delivered: boolean
): TowerPerson {
  const waiting = !!(
    request ||
    person.followUpId ||
    person.bubble ||
    person.status === 'permission'
  )
  const state = stateOf(person.status)
  const watching = person.status === 'monitoring'
  const busy = !waiting && (state === 'busy' || (!!task && (watching || canBanter(person))))
  const fairy = growth?.temporary ?? person.employment === 'temporary'
  function label(): string {
    if (waiting) {
      return request?.kind === 'approval' || person.status === 'permission'
        ? '等你点头'
        : person.bubble || (person.followUpId && !request ? '群里等你答' : '有事问你')
    }
    if (busy) {
      return task ? `忙着 · ${task}` : '忙碌中'
    }
    if (person.status === 'paused') {
      return '暂停中'
    }
    if (person.status === 'unknown') {
      return '等重连'
    }
    if (person.status === 'unconfirmed' || person.status === 'unverifiable') {
      return '状态待核'
    }
    if (state === 'blocked') {
      return '卡住了'
    }
    if (delivered) {
      return '递来新作'
    }
    if (watching) {
      return statusNames.monitoring
    }
    if (growth?.mood) {
      return growth.mood
    }
    return voice(person)[0]
  }
  return { person, growth, waiting, busy, fairy, status: label() }
}

function cluster(people: TowerPerson[], fallback: string): RoomView {
  const attendants = people.filter((p) => p.waiting)
  const working = people.filter((p) => p.busy)
  const headline = attendants.length
    ? `${attendants.length} 位等你答复`
    : working.length
      ? [...new Set(working.map((p) => p.status))].join('、')
      : fallback
  return { people, busy: working.length, fairies: people.filter((p) => p.fairy).length, headline }
}

export function roomResidents({
  people,
  growth,
  signals,
  requests,
  fresh
}: Pick<Snapshot, 'people' | 'growth' | 'signals' | 'requests' | 'fresh'>) {
  const tasks = new Map<string, string>()
  for (const signal of signals) {
    for (const id of signal.workerIds ?? []) {
      if (!tasks.has(id)) {
        tasks.set(id, signal.title)
      }
    }
  }
  const waiting = new Map(requests.map((request) => [request.botId, request]))
  return new Map<string, TowerPerson>(
    people.map((p) => [
      p.id,
      readResident(p, growth.get(p.id), waiting.get(p.id), tasks.get(p.id), fresh.has(p.id))
    ])
  )
}

// A project roster describes membership, not extra employees. Each person occupies one
// physical room. Active visits take priority over their home department.
export function towerSnapshot(input: Snapshot): TowerView {
  const { current, places, seats, requests, fresh, muted, time, calm } = input
  const residents = roomResidents(input)
  const rooms = new Map<string, RoomView>()
  const physical = places.filter((p) => !p.projectId)
  const location = new Map<string, Place>()
  for (const place of physical) {
    for (const id of place.seats) {
      location.set(id, place)
    }
  }
  const here = physical.find((p) => (current.projectId ? p.key === 'project' : p.id === current.id))
  if (here) {
    for (const id of seats) {
      location.set(id, here)
    }
  }
  const fromIds = (ids: string[]) => ids.flatMap((id) => residents.get(id) ?? [])
  for (const place of physical) {
    const own = place.seats.filter((id) => location.get(id) === place)
    const visitors = place === here ? seats.filter((id) => !own.includes(id)) : []
    const present = fromIds([...own, ...visitors])
    const away = place.seats.find((id) => location.get(id) !== place)
    const guest = away && residents.get(away)?.person
    const note =
      away && here ? `${guest ? badgeName(guest) : '同事'}在${current.title}` : place.note
    rooms.set(place.id, cluster(present, note))
  }
  for (const place of places) {
    if (place.projectId) {
      rooms.set(place.id, cluster(fromIds(place.seats), place.note))
    }
  }
  const all = [...residents.values()]
  const totals = cluster(all, '')
  const result: TowerView = {
    rooms,
    fairies: totals.fairies,
    busy: totals.busy,
    people: all.length
  }
  const interval = calm ? 52_000 : 20_000
  if (time % interval >= 8_000 || requests.length) {
    return result
  }
  const free = all.filter(
    ({ person: p, busy, waiting }) =>
      !busy && !waiting && !muted(p.id) && !fresh.has(p.id) && canBanter(p) && location.has(p.id)
  )
  if (!free.length) {
    return result
  }
  const round = Math.floor(time / interval)
  const { person, growth: card } = free[round % free.length]
  const room = location.get(person.id)
  if (!room) {
    return result
  }
  const line = voice(person)
  const remarks = [card?.aside || line[1], line[1], line[5]]
  result.murmur = {
    room: room.id,
    person: badgeName(person),
    text: remarks[Math.floor(round / free.length) % remarks.length]
  }
  return result
}
