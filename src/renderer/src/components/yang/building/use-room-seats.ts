import { useMemo } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import { useOfficeInbox } from '../chat/inbox-store'
import type { Company, OfficePerson } from '../company/roster'
import { useLifePreferences } from '../life/preferences'
import { useBuilding } from './preferences'
import { guestIds } from './guests'
import { useLeisureVisit, visitingSeats } from '../engines/visits'
import type { Place } from './places'

// Room and lift observe the same visitor list, including recent deliveries and muted chatter.
export function useRoomSeats(place: Place, people: OfficePerson[], company: Company) {
  const { requests, deliveries } = useOfficeInbox()
  const { seen, opened } = useBuilding()
  const { quiet } = useLifePreferences()
  const time = useNow(15_000)
  const visit = useLeisureVisit()
  return useMemo(() => {
    const waiting = new Set(requests.map((q) => q.botId))
    const visitors = deliveries
      .filter((r) => r.recorded > seen && !opened.includes(r.id) && time - r.recorded < 900_000)
      .map((r) => r.person)
      .filter((id) => people.some((p) => p.id === id))
    const ids = guestIds(place, people, waiting, visitors, time, quiet)
    if (!ids.length && !place.departmentId && !place.projectId) {
      const department: Record<string, string> = {
        drawing: 'design',
        equipment: 'eng',
        engine: 'eng',
        wiring: 'eng'
      }
      if (department[place.key]) {
        return company.people
          .filter((p) => p.seated && p.profile.departmentId === department[place.key])
          .map((p) => p.id)
      }
    }
    return visitingSeats(ids, place.id, people, visit, time)
  }, [requests, deliveries, seen, opened, time, place, people, company.people, quiet, visit])
}
