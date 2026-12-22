import { useCallback, useMemo, useSyncExternalStore } from 'react'
import * as z from 'zod'
import { outfitCount } from '../growth/wardrobe'

// Local UI choices only. No dialogue, names, work events or chat history.
const key = 'yang.office.life.v1'
const costume = z.object({
  avatar: z
    .number()
    .int()
    .min(0)
    .max(outfitCount - 1)
    .optional(),
  // Only an opaque selection. The delivery desk owns authorship and adoption.
  keepsake: z.string().uuid().optional().catch(undefined),
  accessory: z.enum(['none', 'star', 'leaf', 'moon', 'crown']).optional()
})
export type Costume = z.infer<typeof costume>
const preferences = z.object({
  quiet: z.boolean(),
  muted: z.array(z.string()),
  tempo: z.enum(['regular', 'calm']).optional(),
  costumes: z.record(z.string(), costume).optional().catch(undefined),
  chess: z
    .object({
      day: z.number().int(),
      players: z.tuple([z.string(), z.string()]),
      rule: z.enum(['touch', 'undo'])
    })
    .optional()
})
type Choices = z.infer<typeof preferences>
const defaults: Choices = { quiet: false, muted: [] }
let temporary: string | undefined

function read() {
  if (temporary !== undefined) {
    return temporary
  }
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function decode(raw: string | null): Choices {
  try {
    return raw ? preferences.parse(JSON.parse(raw)) : defaults
  } catch {
    return defaults
  }
}

function listen(refresh: () => void) {
  const sync = (event: StorageEvent) => {
    if (!event.key || event.key === key) {
      refresh()
    }
  }
  window.addEventListener('storage', sync)
  window.addEventListener(key, refresh)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener(key, refresh)
  }
}

export function useLifePreferences() {
  const raw = useSyncExternalStore(listen, read, () => null)
  const choices = useMemo(() => decode(raw), [raw])
  return useMemo(() => ({ ...choices, temporary: temporary !== undefined }), [choices])
}

export function dress(id: string, changes: Costume | null): void {
  changeLife((previous) => {
    const costumes = { ...previous.costumes }
    const key = `local:${id}`
    if (changes) {
      costumes[key] = { ...costumes[key], ...changes }
    } else {
      delete costumes[key]
    }
    return { ...previous, costumes }
  })
}

export function useLifeMute() {
  const { quiet, muted } = useLifePreferences()
  return useCallback((id: string) => quiet || muted.includes(id), [quiet, muted])
}

export function changeLife(update: (previous: Choices) => Choices): void {
  const next = JSON.stringify(update(decode(read())))
  try {
    window.localStorage.setItem(key, next)
    temporary = undefined
  } catch {
    temporary = next
  }
  window.dispatchEvent(new Event(key))
}
