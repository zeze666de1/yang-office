import type { AssetLibrary, AssetPreview, AssetRef } from '../assets/types'
import type { Costume } from '../life/preferences'
import { wearableLayers, slots, type WearableLayer } from './catalogue'

type Bindings = NonNullable<NonNullable<Costume['favorite']>['bindings']>

function unavailable(part: WearableLayer) {
  const name = part === 'action' ? '动作' : slots[part]
  return new Error(`常穿里的${name}已失效或不再可用，保留原穿搭。`)
}

export function wornBindings(assets: AssetLibrary, botId: string) {
  const bindings: Bindings = {}
  for (const part of wearableLayers) {
    const target = { botId, part }
    const frame = assets.frame(target)
    if (!frame) {
      continue
    }
    if (frame.state !== 'adopted' || assets.access(target, frame.ref) === 'denied') {
      throw unavailable(part)
    }
    bindings[part] = frame.changeId
  }
  return Object.keys(bindings).length ? bindings : undefined
}

function samePart(a: AssetRef, b: AssetRef) {
  return a.packId === b.packId && a.version === b.version && a.partId === b.partId
}

// Withdrawal removes an installation, not necessarily the wearer's grant.
// Resolve against this person's own history, then apply today's visibility rules.
function currentParts(assets: AssetLibrary, botId: string, bindings: Bindings) {
  return wearableLayers.flatMap((part) => {
    const id = bindings[part]
    if (!id) {
      return []
    }
    const target = { botId, part }
    const saved = assets
      .history(target)
      .find((event) => event.id === id && event.operation === 'adopt')
    const item =
      saved &&
      assets
        .list(undefined, target)
        .find(
          (candidate) =>
            samePart(saved.ref, candidate) &&
            (!saved.attribution || saved.attribution.sha256 === candidate.sha256)
        )
    if (!item || assets.access(target, item) === 'denied') {
      throw unavailable(part)
    }
    return [{ target, item }]
  })
}

export function previewFavorite(
  assets: AssetLibrary,
  botId: string,
  bindings: Bindings,
  version: string
) {
  const previews: AssetPreview[] = []
  try {
    for (const { target, item } of currentParts(assets, botId, bindings)) {
      const current = assets.frame(target)
      if (current?.state === 'preview') {
        throw new Error('请先结束当前试穿。')
      }
      if (current && samePart(current.ref, item)) {
        continue
      }
      previews.push(
        assets.preview(target, item, {
          originalId: current?.ref.partId ?? 'original',
          originalVersion: version
        })
      )
    }
    return previews
  } catch (error) {
    for (const preview of previews) {
      assets.cancel(preview)
    }
    throw error
  }
}

export function stillWearing(assets: AssetLibrary, botId: string, bindings: Bindings) {
  return currentParts(assets, botId, bindings).every(({ target, item }) => {
    const current = assets.frame(target)
    return !!current && samePart(current.ref, item)
  })
}

export function canAdopt(assets: AssetLibrary, entry: AssetPreview) {
  const frame = assets.frame(entry.target)
  return (
    frame?.state === 'preview' &&
    frame.changeId === entry.id &&
    assets.access(entry.target, entry.ref) !== 'denied'
  )
}

// Never undo a later edit. The library checks the exact change ID again on write.
export async function wearPreviews(
  assets: AssetLibrary,
  previews: AssetPreview[],
  valid: () => boolean,
  commit: () => boolean
) {
  const applied: AssetPreview[] = []
  const expired = '试穿已失效，保留原穿搭。'
  try {
    for (const preview of previews) {
      if (!valid() || !canAdopt(assets, preview)) {
        throw new Error(expired)
      }
      applied.push(await assets.adopt(preview))
    }
    if (!valid() || !commit()) {
      throw new Error(expired)
    }
  } catch (error) {
    for (const entry of previews) {
      assets.cancel(entry)
    }
    let partial = false
    for (const entry of applied.toReversed()) {
      try {
        if (assets.frame(entry.target)?.changeId === entry.id) {
          await assets.undo(entry.target, entry.id)
        }
      } catch {
        partial = true
      }
    }
    if (partial) {
      throw new Error('部分新件没能还原，请核对本人当前穿搭。')
    }
    throw error
  }
}
