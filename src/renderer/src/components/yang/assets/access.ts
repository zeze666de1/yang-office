import type { Atlas } from './atlas'
import { compatible, packKey, targetKey } from './bindings'
import type { PackEntry, PartGrant, PackChange, Registry } from './storage'
import type { AssetAccess, AssetKind, AssetOrigin, AssetPart, AssetRef, AssetTarget } from './types'

type Catalog = {
  companyId: string
  registry: Registry
  atlases: ReadonlyMap<string, Atlas>
}

function accessTo(
  companyId: string,
  entry: PackEntry,
  part: AssetPart,
  target?: AssetTarget
): { part: AssetPart; access: AssetAccess; registration?: PartGrant } | undefined {
  if (!entry.active || (target && !compatible(target, part))) {
    return
  }
  if (entry.grants === undefined) {
    return { part, access: 'public' }
  }
  const registration = entry.grants.find((row) => row.partId === part.partId)
  if (!registration || registration.companyId !== companyId) {
    return
  }
  if (target && targetKey(registration.target) === targetKey(target)) {
    return { part, registration, access: registration.shared ? 'shared' : 'private' }
  }
  return registration.shared === true ? { part, registration, access: 'borrowed' } : undefined
}

function originalId(target: AssetTarget) {
  if ('botId' in target) {
    return target.botId
  }
  return 'instanceId' in target ? target.instanceId : target.roomId
}

/** Bind only compatible parts. Other slots in a mixed pack remain unavailable until selected. */
function registerParts(
  companyId: string,
  entry: PackEntry,
  parts: AssetPart[],
  target?: AssetTarget,
  source?: AssetOrigin
) {
  const { grants } = entry
  if (grants === undefined) {
    return entry
  }
  if (!target) {
    throw new Error('请先选择要试装的员工或物品。')
  }
  if ('instanceId' in target && !target.slot) {
    const slots = new Set(parts.filter((part) => compatible(target, part)).map((part) => part.slot))
    if (slots.size > 1) {
      throw new Error('混合包包含多类物件，请指定这件物品的用途。')
    }
  }
  const origin = source ?? { originalId: originalId(target) }
  const additions: PartGrant[] = []
  for (const part of parts) {
    if (compatible(target, part) && !grants.some((row) => row.partId === part.partId)) {
      additions.push({
        partId: part.partId,
        companyId,
        target,
        origin,
        shared: false,
        at: Date.now()
      })
    }
  }
  return additions.length ? { ...entry, grants: [...grants, ...additions] } : entry
}

function registration(registry: Registry, ref: AssetRef) {
  return registry.packs.find((entry) => packKey(entry) === packKey(ref))
}

export function readPart(catalog: Catalog, target: AssetTarget, ref: AssetRef) {
  const entry = registration(catalog.registry, ref)
  const part = catalog.atlases.get(packKey(ref))?.parts.find((item) => item.partId === ref.partId)
  return entry && part && accessTo(catalog.companyId, entry, part, target)
}

export function partAccess(catalog: Catalog, target: AssetTarget, ref: AssetRef): AssetAccess {
  return readPart(catalog, target, ref)?.access ?? 'denied'
}

export function availableParts(catalog: Catalog, kind?: AssetKind, target?: AssetTarget) {
  const parts = catalog.registry.packs.flatMap((entry) => {
    const atlas = catalog.atlases.get(packKey(entry))
    return (
      atlas?.parts.filter(
        (part) => (!kind || part.kind === kind) && accessTo(catalog.companyId, entry, part, target)
      ) ?? []
    )
  })
  return structuredClone(parts)
}

export function sharePart(catalog: Catalog, target: AssetTarget, ref: AssetRef, shared: boolean) {
  const entry = registration(catalog.registry, ref)
  const access = partAccess(catalog, target, ref)
  if (!entry?.grants || (access !== 'private' && access !== 'shared')) {
    throw new Error('只能在原登记的员工或物品处调整共用。')
  }
  if (shared === (access === 'shared')) {
    return
  }
  const grants = entry.grants.map((row) => (row.partId === ref.partId ? { ...row, shared } : row))
  const { revision, packs, events } = catalog.registry
  return {
    revision: revision + 1,
    packs: packs.map((pack) => (pack === entry ? { ...entry, grants } : pack)),
    events
  }
}

export async function registerAtlas(
  { registry, atlases, companyId }: Catalog,
  atlas: Atlas,
  file: Blob,
  selected: { target?: AssetTarget; origin?: AssetOrigin },
  save: (next: Registry, change?: PackChange, atlas?: Atlas) => Promise<void>
) {
  const { version, packId } = atlas.parts[0]
  const key = packKey({ version, packId })
  try {
    const { revision, events, packs } = registry
    const existing = registration(registry, atlas.parts[0])
    if (existing && existing.digest !== atlas.digest) {
      throw new Error('该版本已登记其他内容，请使用新版本号。')
    }
    const entry: PackEntry = existing ?? {
      packId,
      version,
      active: true,
      digest: atlas.digest,
      grants: []
    }
    const mounted = entry.active ? entry : { ...entry, active: true }
    const registered = registerParts(
      companyId,
      mounted,
      atlas.parts,
      selected.target,
      selected.origin
    )
    const visible = atlas.parts.filter((part) =>
      accessTo(companyId, registered, part, selected.target)
    )
    if (!visible.length) {
      return []
    }
    const load = !atlases.has(key)
    if (load || registered !== existing) {
      const next = packs.filter((item) => packKey(item) !== key)
      next.push(registered)
      await save(
        { revision: revision + 1, events, packs: next },
        load ? { packId, version, file } : undefined,
        load ? atlas : undefined
      )
    }
    return structuredClone(visible)
  } finally {
    if (atlases.get(key) !== atlas) {
      URL.revokeObjectURL(atlas.url)
    }
  }
}
