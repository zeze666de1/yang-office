import { useSyncExternalStore } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { companyKey } from '../company/profile-key'
import type { OfficePerson } from '../company/roster'

type Visit = { guest: string; host: string; roomId: string; until: number; scope: string }
const listeners = new Set<() => void>()
let visit: Visit | undefined

export function visitColleague(guest: string, host: string, roomId: string) {
  visit = { guest, host, roomId, until: Date.now() + 120_000, scope: companyKey('visit') }
  for (const listener of listeners) {
    listener()
  }
}

export function useLeisureVisit() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const current = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    () => visit,
    () => undefined
  )
  return profile && current?.scope === companyKey('visit', profile) ? current : undefined
}

export function visitingSeats(
  ids: string[],
  roomId: string,
  people: OfficePerson[],
  current: Visit | undefined,
  now: number
) {
  if (
    !current ||
    now >= current.until ||
    (!roomId.startsWith('dept/') && !roomId.startsWith('office/'))
  ) {
    return ids
  }
  const available = (id: string) =>
    people.some((p) => p.id === id && !p.bubble && !p.status && !p.followUpId)
  if (!available(current.guest) || !available(current.host)) {
    return ids
  }
  const present = ids.filter((id) => id !== current.guest)
  return roomId === current.roomId && present.includes(current.host)
    ? [...present, current.guest]
    : present
}
