import { useEffect } from 'react'
import { spaces } from '../building/places'
import type { Company, OfficePerson } from '../company/roster'
import { owners } from './reservations'
import { seatAssignments } from './seats'
import { rememberSeats, useSpace } from './store'
import type { Space } from './types'

// Only a complete native roster may retire an old automatic assignment. Never use
// the current animation, visible page, partial startup roster or a contractor's preview.
export function rememberHomes(company: Company, people: OfficePerson[], space: Space) {
  if (company.state !== 'ready' || company.problem || !company.groupsLoaded) {
    return
  }
  for (const place of spaces(company, people, space)) {
    if (!place.departmentId && !place.projectId && place.id !== 'unassigned') {
      continue
    }
    const group = company.groups.find((g) => g.id === place.projectId)
    const assigned = seatAssignments(place, place.seats, space, group?.members)
    const occupied = new Set([...assigned.values()].map((piece) => piece.instanceId))
    const seats = owners(space, place.id)
    for (const id of seats.keys()) {
      if (!occupied.has(id)) {
        seats.delete(id)
      }
    }
  }
  rememberSeats(space)
}

export function useHomeSeats(company: Company, people: OfficePerson[]) {
  const space = useSpace()
  useEffect(() => {
    rememberHomes(company, people, space)
  }, [company, people, space])
  return space
}
