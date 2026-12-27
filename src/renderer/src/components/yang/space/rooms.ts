import type { Place } from '../building/places'
import type { OfficePerson } from '../company/roster'
import { baseFloors, floorChoices } from './levels'
import type { Space } from './types'

// Called on fresh places only. Employment and project membership stay with the native roster.
export function expandRooms(
  rooms: Place[],
  space: Space,
  people: OfficePerson[],
  create: (key: string, id: string) => Place
) {
  const floors = new Map(floorChoices(space).map((f) => [f.id, f.title]))
  const relocated = new Set<string>()
  for (const office of space.offices) {
    const plan = space.rooms.find((p) => p.id === office.id)
    const added = create(office.key, office.id)
    added.title = office.title
    added.departmentId = office.departmentId
    added.level = floors.get(office.floorId) ?? added.level
    for (const piece of plan?.pieces ?? []) {
      const { personId, sessionId } = piece
      if (!personId || sessionId || relocated.has(personId)) {
        continue
      }
      const member = people.find((p) => p.id === personId)
      if (!member || (office.departmentId && member.departmentId !== office.departmentId)) {
        continue
      }
      added.seats.push(personId)
      relocated.add(personId)
    }
    rooms.push(added)
  }
  const order = new Map<string, number>()
  for (const room of rooms) {
    if (room.projectId) {
      continue
    }
    const move = space.moves.find((m) => m.roomId === room.id)
    const floorId = move?.floorId ?? baseFloors.find((f) => f.title === room.level)?.id
    if (floorId) {
      room.level = floors.get(floorId) ?? room.level
    }
    if (move?.order !== undefined) {
      order.set(room.id, move.order)
    }
    if (relocated.size && !room.id.startsWith('office/')) {
      room.seats = room.seats.filter((id) => !relocated.has(id))
    }
  }
  return rooms.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
}
