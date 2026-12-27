import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { companyKey } from '../company/profile-key'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import * as z from 'zod'
import { outfitCount } from '../growth/wardrobe'
import { lookSchema, wearableLayers } from '../expressions/catalogue'

// Local UI choices only. No dialogue, names, work events or chat history.
const legacy = 'yang.office.life.v1'
const key = 'yang.office.life.v2'
const wear = z.object({
  avatar: z
    .number()
    .int()
    .min(0)
    .max(outfitCount - 1)
    .optional()
    .catch(undefined),
  parts: lookSchema.optional().catch(undefined),
  // Only an opaque selection. The delivery desk owns authorship and adoption.
  keepsake: z.string().uuid().optional().catch(undefined),
  accessory: z.enum(['none', 'star', 'leaf', 'moon', 'crown']).optional().catch(undefined)
})
const costume = wear.extend({
  before: wear.optional().catch(undefined),
  favorite: wear
    .extend({
      // Local adoption IDs only. Assets, ownership and grants stay in the library.
      bindings: z.partialRecord(z.enum(wearableLayers), z.string().uuid()).optional()
    })
    .optional()
    .catch(undefined),
  revision: z.string().max(180).optional().catch(undefined),
  chosen: z.array(z.string().max(30)).max(12).optional().catch(undefined)
})
export type Costume = z.infer<typeof costume>
const preferences = z.object({
  quiet: z.boolean(),
  muted: z.array(z.string()),
  tempo: z.enum(['regular', 'calm']).optional(),
  costumes: z.record(z.string(), costume.catch({})).optional().catch(undefined),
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
type Snapshot = Choices & {
  scope: string
  raw: string | null
  temporary: boolean
  problem?: string
}
const blocked: Snapshot = {
  ...defaults,
  scope: '',
  temporary: false,
  raw: null,
  problem: '正在核对当前公司。'
}
const temporary = new Map<string, string>()
let cached: Snapshot | undefined

function snapshot(): Snapshot {
  let scope: string
  try {
    scope = companyKey(key)
  } catch {
    return blocked
  }
  const pending = temporary.get(scope)
  let raw: string | null
  try {
    raw =
      pending ??
      window.localStorage.getItem(scope) ??
      (scope === key ? window.localStorage.getItem(legacy) : null)
  } catch {
    return blocked
  }
  if (cached?.scope === scope && cached.raw === raw && cached.temporary === !!pending) {
    return cached
  }
  try {
    const choices = raw === null ? defaults : preferences.parse(JSON.parse(raw))
    cached = { ...choices, scope, raw, temporary: !!pending }
  } catch {
    cached = {
      ...defaults,
      scope,
      raw,
      temporary: false,
      problem: '造型记录暂时读不全，已保留原件。'
    }
  }
  return cached
}

function listen(refresh: () => void) {
  const sync = (event: StorageEvent) => {
    if (
      !event.key ||
      event.key === cached?.scope ||
      (cached?.scope === key && event.key === legacy)
    ) {
      refresh()
    }
  }
  window.addEventListener('storage', sync)
  const unsubscribe = subscribeAppStoreKeys(['activeOrcaProfileId'], refresh)
  window.addEventListener(key, refresh)
  return () => {
    window.removeEventListener('storage', sync)
    unsubscribe()
    window.removeEventListener(key, refresh)
  }
}

export function useLifePreferences(): Choices & {
  temporary: boolean
  scope?: string
  problem?: string
} {
  const current = useSyncExternalStore(listen, snapshot, () => blocked)
  return useMemo(() => {
    const { scope, temporary, problem } = current
    return { ...preferences.parse(current), scope, temporary, problem }
  }, [current])
}

export function readCostume(id: string) {
  return snapshot().costumes?.[`local:${id}`]
}

export function lifeScope(profile?: string) {
  const current = snapshot()
  return current.problem || (profile && current.scope !== companyKey(key, profile))
    ? ''
    : current.scope
}

export function dress(id: string, changes: Costume | null): void {
  changeLife((previous) => {
    const costumes = { ...previous.costumes }
    const key = `local:${id}`
    if (changes) {
      costumes[key] = {
        ...costumes[key],
        ...changes,
        revision: changes.revision ?? costumes[key]?.revision ?? createNonSecureContextUuid()
      }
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
  const before = snapshot()
  if (before.problem) {
    return
  }
  const next = JSON.stringify(preferences.parse(update(preferences.parse(before))))
  if (before !== snapshot()) {
    return
  }
  try {
    window.localStorage.setItem(before.scope, next)
    temporary.delete(before.scope)
  } catch {
    temporary.set(before.scope, next)
  }
  window.dispatchEvent(new Event(key))
}
