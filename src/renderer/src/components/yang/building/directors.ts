import type { RoomSignal } from '../chat/room-signals'
import { contactNames } from '../cube/navigation'
import type { Growth } from '../growth/profile'
import type { Place } from './places'
import { readResident } from './tower-state'

const prefix = (place: Place) => `director/${encodeURIComponent(place.id)}/`

/** Resolve against the live roster every time. An old key cannot open a replacement's office. */
export function locateRoom(places: Place[], room: string, growth: ReadonlyMap<string, Growth>) {
  const department =
    places.find((p) => p.id === room || (p.departmentId && room.startsWith(prefix(p)))) ?? places[0]
  const offices: Place[] = []
  if (department.departmentId) {
    const names = contactNames(growth)
    const theme =
      department.key === 'common' && /外联|会客/.test(department.title)
        ? 'external'
        : department.key
    for (const id of department.seats) {
      const person = growth.get(id)
      if (
        !person?.seated ||
        person.departmentId !== department.departmentId ||
        person.position !== 'director'
      ) {
        continue
      }
      offices.push({
        id: prefix(department) + encodeURIComponent(id),
        key: `director-${theme}`,
        parent: department,
        departmentId: department.departmentId,
        title: `总监室 · ${names.get(id) ?? person.name}`,
        level: department.level,
        action: 'growth',
        note: `${person.department} · 点人当面交接，翻文件架找原件`,
        seats: [id]
      })
    }
  }
  return { department, offices, place: offices.find((p) => p.id === room) ?? department }
}

export function projectOnBoard(card: Growth, signals: readonly RoomSignal[], current?: string) {
  const rooms = card.rooms.filter((room) => room.seated && !room.archived && !room.released)
  const active = signals.find(
    (s) =>
      s.workerIds?.includes(card.id) && rooms.some((r) => r.id === s.room && r.groupId === s.group)
  )
  const room = rooms.find((r) => r.id === (active?.room ?? current)) ?? rooms[0]
  const working = !!active && readResident(card, card, undefined, active.title, false).busy
  return room && { id: room.id, name: room.name, working }
}
