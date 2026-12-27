import { useMemo, useSyncExternalStore } from 'react'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { officeRoster } from '../../../../../shared/yang-company/directory'
import { officeFaces } from '../growth/Portrait'
import { officeOutfits } from '../growth/wardrobe'
import { useLifePreferences } from '../life/preferences'
import { companyKey } from './profile-key'
import type { Company } from './roster'

type Directory = Company['directory']
type Bots = Company['bots']

// The host stores an explicitly chosen mascot exactly like a randomly seeded one.
// Keep only the employee ids that opted out of the role preview in this profile.
const key = 'yang.office.hire-pictures.v1'
const pending = new Map<string, string>()
const listeners = new Set<() => void>()

function read(scope: string) {
  return pending.get(scope) ?? window.localStorage.getItem(scope)
}

function snapshot() {
  try {
    return read(companyKey(key))
  } catch {
    return null
  }
}

function picked(raw: string | null) {
  try {
    const ids: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) {
      return new Set<string>(ids)
    }
  } catch {
    // Preserve an unreadable record.
  }
  return undefined
}

function subscribe(change: () => void) {
  listeners.add(change)
  const stop = subscribeAppStoreKeys(['activeOrcaProfileId'], change)
  window.addEventListener('storage', change)
  return () => {
    stop()
    listeners.delete(change)
    window.removeEventListener('storage', change)
  }
}

export function keepHirePicture(profile: string, bot: Bots[number]) {
  if (bot.hostId !== LOCAL_EXECUTION_HOST_ID || parseBotAvatar(bot.avatar)?.kind !== 'mascot') {
    return
  }
  const scope = companyKey(key, profile)
  let raw: string
  try {
    const ids = picked(read(scope))
    if (!ids) {
      return
    }
    raw = JSON.stringify([...ids.add(bot.id)])
  } catch {
    return
  }
  try {
    window.localStorage.setItem(scope, raw)
    pending.delete(scope)
  } catch {
    pending.set(scope, raw)
  }
  for (const change of listeners) {
    change()
  }
}

// The native sidebar and full staff register also list people without a current room.
export function identityFaces(
  directory: Directory,
  bots: Bots,
  preferences: ReturnType<typeof useLifePreferences>,
  selections = snapshot()
) {
  const local = bots.filter((b) => b.hostId === LOCAL_EXECUTION_HOST_ID)
  const roster = officeRoster(directory, local, [])
  const outfits = officeOutfits(roster, local, preferences)
  const chosen = picked(selections)
  const ids = new Set(
    local
      .filter(
        (b) =>
          !b.avatarOutfit &&
          !b.avatarColor &&
          !b.importedFrom &&
          !b.avatarRevision &&
          (!b.avatar ||
            (parseBotAvatar(b.avatar)?.kind === 'mascot' && chosen && !chosen.has(b.id)))
      )
      .map((b) => b.id)
  )
  return officeFaces(
    roster.filter((person) => ids.has(person.id)),
    (id) => outfits.get(id)
  )
}

export function useIdentityFaces(directory: Directory, bots: Bots) {
  const preferences = useLifePreferences()
  const selections = useSyncExternalStore(subscribe, snapshot, snapshot)
  return useMemo(
    () => identityFaces(directory, bots, preferences, selections),
    [directory, bots, preferences, selections]
  )
}
