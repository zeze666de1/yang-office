import { dress, lifeScope, readCostume, type Costume } from '../life/preferences'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import type { LeisureProvider } from '../engines/leisure-actions'
import type { AssetLibrary } from '../assets/types'
import { wornBindings } from './favorite'
import {
  catalogue,
  lookKey,
  lookSlots,
  partFor,
  slots,
  type Look,
  type LookSlot
} from './catalogue'

export { slots, type Look, type LookSlot } from './catalogue'

export type LookDraft = { avatar?: number; parts: Look }
export type LookSnapshot = LookDraft & { botId: string; version: string; manual: readonly string[] }

export function readLook(botId: string): LookSnapshot {
  const saved = readCostume(botId)
  const { parts } = draftOf(saved)
  const seed = JSON.stringify([lifeScope(), botId, saved?.avatar, saved?.accessory])
  return {
    botId,
    avatar: saved?.avatar,
    parts,
    manual: saved?.chosen ?? (saved?.accessory ? ['pin'] : []),
    version: saved?.revision ?? `original-${englishTextHash(seed)}`
  }
}

export function lookOptions(botId: string, slot?: LookSlot) {
  const current = readLook(botId)
  return catalogue
    .filter((item) => !slot || item.slot === slot)
    .map((item) => ({
      ...item,
      selected: item.id === (current.parts[item.slot] ?? 'original'),
      manual: current.manual.includes(item.slot)
    }))
}

export function wearOf(saved?: Costume) {
  return {
    parts: saved?.parts,
    avatar: saved?.avatar,
    accessory: saved?.accessory
  }
}

export function draftOf(saved?: Costume): LookDraft {
  const parts = { ...saved?.parts }
  if (saved?.accessory) {
    parts.pin = saved.accessory
  }
  return { avatar: saved?.avatar, parts }
}

export function sameDraft(a: LookDraft, b: LookDraft) {
  return a.avatar === b.avatar && lookKey(a.parts) === lookKey(b.parts)
}

function wear(draft: LookDraft): ReturnType<typeof wearOf> {
  const parts = { ...draft.parts }
  const pin = parts.pin
  delete parts.pin
  return {
    parts: Object.keys(parts).length ? parts : undefined,
    avatar: draft.avatar,
    accessory:
      pin === 'star' || pin === 'moon' || pin === 'leaf' || pin === 'crown' || pin === 'none'
        ? pin
        : undefined
  }
}

export function saveLook(
  botId: string,
  draft: LookDraft,
  version: string,
  auto = false
): LookSnapshot | undefined {
  if (!botId || !lifeScope() || readLook(botId).version !== version) {
    return
  }
  if (
    draft.avatar != null &&
    (!Number.isInteger(draft.avatar) || draft.avatar < 0 || draft.avatar > 11)
  ) {
    return
  }
  const old = readCostume(botId)
  const parts: Look = {}
  for (const slot of lookSlots) {
    const id = draft.parts[slot]
    if (!id || id === 'original') {
      continue
    }
    if (!partFor(slot, id)) {
      return
    }
    parts[slot] = id
  }
  const before = wearOf(old)
  const next = wear({ avatar: draft.avatar, parts })
  const revision = createNonSecureContextUuid()
  const manual = readLook(botId).manual
  const chosen = auto
    ? [...manual]
    : lookSlots.filter(
        (slot) => parts[slot] && (manual.includes(slot) || draftOf(old).parts[slot] !== parts[slot])
      )
  dress(botId, { ...next, before, revision, chosen })
  const current = readLook(botId)
  return current.version === revision && sameDraft(current, { avatar: draft.avatar, parts })
    ? current
    : undefined
}

export function applyLook(
  botId: string,
  slot: LookSlot,
  partId: string,
  expectedVersion: string,
  auto = false
) {
  const current = readLook(botId)
  if (!partFor(slot, partId) || (auto && current.manual.includes(slot))) {
    return
  }
  return saveLook(
    botId,
    { ...current, parts: { ...current.parts, [slot]: partId } },
    expectedVersion,
    auto
  )
}

export function restoreLook(botId: string, expectedVersion: string) {
  const before = readCostume(botId)?.before
  return before ? saveLook(botId, draftOf(before), expectedVersion) : undefined
}

export function rememberLook(
  botId: string,
  draft: LookDraft,
  assets: AssetLibrary,
  revision: string
) {
  if (!botId || !lifeScope(assets.companyId) || readLook(botId).version !== revision) {
    return false
  }
  const favorite = { ...wear(draft), bindings: wornBindings(assets, botId) }
  dress(botId, { favorite, revision })
  const saved = readCostume(botId)?.favorite
  return (
    !!saved &&
    sameDraft(draftOf(saved), draft) &&
    JSON.stringify(saved.bindings) === JSON.stringify(favorite.bindings)
  )
}

export const leisureLooks: LeisureProvider = ({ person }) => {
  if (person.temporary) {
    return []
  }
  const { id } = person
  const at = readLook(id)
  return (['fabric', 'prop', 'glasses'] as const).flatMap((slot) =>
    lookOptions(id, slot)
      .filter((item) => !item.manual && !item.selected && !['none', 'original'].includes(item.id))
      .slice(0, 2)
      .map((item) => ({
        kind: 'wear' as const,
        id: `${slot}.${item.id}`,
        label: `试试${item.label} · ${slots[slot]}`,
        apply: ({ active }: { active: () => boolean }) => {
          if (!active()) {
            return
          }
          const result = applyLook(id, slot, item.id, at.version, true)
          return result ? `换上了${item.label} · ${result.version}` : undefined
        }
      }))
  )
}
