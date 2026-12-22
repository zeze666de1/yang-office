import { useMemo, useSyncExternalStore } from 'react'
import { z } from 'zod'

const shortcut = z.object({
  id: z.string().min(1),
  title: z.string(),
  station: z.enum(['gear', 'wiring', 'discovery'])
})
export type Shortcut = z.infer<typeof shortcut>
export type WorkshopStation = Shortcut['station']

const setting = shortcut.extend({
  personId: z.string(),
  mode: z.enum(['pin', 'off']),
  open: z.enum(['try', 'lend']).optional(),
  picture: z.object({ id: z.string().min(1), adopted: z.boolean() }).optional(),
  projectId: z.string().min(1).optional()
})
export type Setting = z.infer<typeof setting>
const key = 'yang.office.workshop.shortcuts.v1'
let temporary: string | undefined

function read() {
  try {
    return temporary ?? window.localStorage.getItem(key)
  } catch {
    return temporary ?? null
  }
}

function decode(raw: string | null): Setting[] {
  try {
    return raw ? z.array(setting).parse(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

function subscribe(refresh: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === key || !event.key) {
      refresh()
    }
  }
  window.addEventListener(key, refresh)
  window.addEventListener('storage', sync)
  return () => {
    window.removeEventListener(key, refresh)
    window.removeEventListener('storage', sync)
  }
}

export function useWorkshopSettings() {
  const raw = useSyncExternalStore(subscribe, read, () => null)
  return useMemo(() => decode(raw), [raw])
}

export function useWorkshopChoices(personId?: string) {
  const settings = useWorkshopSettings()
  return useMemo(() => settings.filter((e) => e.personId === personId), [settings, personId])
}

export function useWorkshopPins(personId?: string): Shortcut[] {
  const settings = useWorkshopChoices(personId)
  return useMemo(() => settings.filter((item) => item.mode === 'pin'), [settings])
}

// Save only presentation choices. Never store file contents, replies or server settings.
export function setShortcut(
  personId: string,
  item: Shortcut,
  mode: Setting['mode'] | null,
  appearance?: Pick<Setting, 'picture' | 'projectId' | 'open'>
) {
  const choices = decode(read())
  const others = choices.filter((e) => e.personId !== personId || e.id !== item.id)
  const previous = choices.find((e) => e.personId === personId && e.id === item.id)
  const { picture, projectId, open } = appearance ?? previous ?? {}
  const next = JSON.stringify(
    mode
      ? [...others, setting.parse({ ...item, personId, mode, picture, projectId, open })]
      : others
  )
  try {
    window.localStorage.setItem(key, next)
    temporary = undefined
  } catch {
    temporary = next
  }
  window.dispatchEvent(new Event(key))
  return temporary === undefined
}
