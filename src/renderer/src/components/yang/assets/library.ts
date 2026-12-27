import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { RoomLayer } from '../rooms/module-types'
import { availableParts, partAccess, readPart, registerAtlas, sharePart } from './access'
import { decodeAtlas, displayFrame, loadMounts, localCopy, type Atlas } from './atlas'
import {
  asEvent,
  bindings,
  layerTarget,
  packKey,
  previewAt,
  recordUnmount,
  targetKey
} from './bindings'
import {
  localStorageForAssets,
  StaleRegistry,
  watchAssets,
  type AssetStorage,
  type PackChange,
  type Registry
} from './storage'
import type {
  AssetFrame,
  AssetKind,
  AssetLibrary,
  AssetOrigin,
  AssetPreview,
  AssetRef,
  AssetTarget
} from './types'

const libraries = new Map<string, AssetLibrary>()

export function officeAssets(companyId: string): AssetLibrary {
  if (!companyId.trim()) {
    throw new Error('请先选择公司。')
  }
  let library = libraries.get(companyId)
  if (!library) {
    library = new CompanyAssets(companyId, localStorageForAssets(companyId))
    libraries.set(companyId, library)
  }
  return library
}

export class CompanyAssets implements AssetLibrary {
  readonly companyId: string
  private readonly storage: AssetStorage
  private readonly atlases = new Map<string, Atlas>()
  private readonly previews = new Map<string, AssetPreview>()
  private readonly listeners = new Set<() => void>()
  private registry: Registry = { revision: 0, packs: [], events: [] }
  private stacks = bindings([])
  private loading?: Promise<void>
  private channel?: BroadcastChannel
  private busy = false
  private change = 0

  constructor(companyId: string, storage: AssetStorage) {
    this.companyId = companyId
    this.storage = storage
  }

  get revision() {
    return this.change
  }

  get unavailable() {
    return this.registry.packs
      .filter((entry) => entry.active && !this.atlases.has(packKey(entry)))
      .map(({ packId, version }) => ({ packId, version }))
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    if (!this.channel) {
      this.channel = watchAssets(this.companyId, () => this.refresh())
      if (this.loading) {
        this.loading = undefined
        void this.ready().catch(() => {})
      }
    }
    return () => {
      this.listeners.delete(listener)
      if (!this.listeners.size) {
        this.previews.clear()
        this.channel?.close()
        this.channel = undefined
      }
    }
  }

  private publish() {
    this.change++
    for (const listener of this.listeners) {
      listener()
    }
  }

  private forget(key: string) {
    const atlas = this.atlases.get(key)
    if (atlas) {
      URL.revokeObjectURL(atlas.url)
      this.atlases.delete(key)
    }
  }

  private async refresh() {
    const next = await this.storage.read()
    if (next.revision <= this.registry.revision) {
      return
    }
    const { fresh, mounted } = await loadMounts(this.storage, next.packs, this.atlases)
    if (next.revision <= this.registry.revision) {
      for (const atlas of fresh.values()) {
        URL.revokeObjectURL(atlas.url)
      }
      return
    }
    for (const key of this.atlases.keys()) {
      if (!mounted.has(key)) {
        this.forget(key)
      }
    }
    for (const [key, atlas] of fresh) {
      this.forget(key)
      this.atlases.set(key, atlas)
    }
    this.applyRegistry(next)
    this.publish()
  }

  private applyRegistry(next: Registry) {
    // A remote change can replace the original under a preview, even with the same part.
    for (const event of next.events.slice(this.registry.events.length)) {
      this.previews.delete(targetKey(event.target))
    }
    this.registry = next
    this.stacks = bindings(next.events)
    for (const [key, preview] of this.previews) {
      if (
        this.access(preview.target, preview.ref) === 'denied' ||
        (preview.previous && !this.atlases.has(packKey(preview.previous)))
      ) {
        this.previews.delete(key)
      }
    }
  }

  ready() {
    this.loading ??= this.refresh().catch((error) => {
      this.loading = undefined
      throw error
    })
    return this.loading
  }

  private async save(next: Registry, change?: PackChange, atlas?: Atlas) {
    if (this.busy) {
      throw new Error('上一项素材变更正在保存。')
    }
    this.busy = true
    try {
      await this.storage.save(next, change)
      if (next.revision > this.registry.revision) {
        if (change) {
          const key = packKey(change)
          this.forget(key)
          if (atlas) {
            this.atlases.set(key, atlas)
          }
        }
        this.applyRegistry(next)
        this.channel?.postMessage(next.revision)
        this.publish()
      }
    } catch (error) {
      if (error instanceof StaleRegistry) {
        await this.refresh()
      }
      throw error
    } finally {
      this.busy = false
    }
  }

  private catalog() {
    return { registry: this.registry, companyId: this.companyId, atlases: this.atlases }
  }

  async register(input: Blob, target?: AssetTarget, origin?: AssetOrigin) {
    const selected = structuredClone({ target, origin })
    await this.ready()
    const file = await localCopy(input)
    const atlas = await decodeAtlas(file)
    return registerAtlas(this.catalog(), atlas, file, selected, (next, change, mount) =>
      this.save(next, change, mount)
    )
  }

  list(kind?: AssetKind, target?: AssetTarget) {
    return availableParts(this.catalog(), kind, target)
  }

  access(target: AssetTarget, ref: AssetRef) {
    return partAccess(this.catalog(), target, ref)
  }

  async setShared(target: AssetTarget, ref: AssetRef, shared: boolean) {
    const selected = structuredClone({ target, ref })
    await this.ready()
    const next = sharePart(this.catalog(), selected.target, selected.ref, shared)
    if (next) {
      await this.save(next)
    }
  }

  private active(target: AssetTarget) {
    return this.stacks.get(targetKey(target))?.findLast((event) => {
      const key = packKey(event.ref)
      return this.atlases.get(key)?.frames.has(event.ref.partId)
    })
  }

  preview(target: AssetTarget, ref: AssetRef, origin: AssetOrigin) {
    const item = readPart(this.catalog(), target, ref)
    if (this.busy || !item || !origin.originalId) {
      throw new Error('当前物品或部位不能试用这个版本。')
    }
    const { author, source, license, sha256, packId, version, partId } = item.part
    const preview = structuredClone({
      target,
      ref: { packId, version, partId },
      origin,
      registration: item.registration,
      attribution: { author, source, license, sha256 },
      previous: this.active(target)?.ref ?? null,
      id: createNonSecureContextUuid()
    })
    this.previews.set(targetKey(target), preview)
    this.publish()
    return structuredClone(preview)
  }

  cancel(preview: AssetPreview) {
    const key = targetKey(preview.target)
    if (this.previews.get(key)?.id === preview.id) {
      this.previews.delete(key)
      this.publish()
    }
  }

  async adopt(preview: AssetPreview) {
    const pending = this.previews.get(targetKey(preview.target))
    if (
      !pending ||
      pending.id !== preview.id ||
      this.access(pending.target, pending.ref) === 'denied'
    ) {
      throw new Error('预览已取消或修改，请按当前版本确认。')
    }
    const event = asEvent(pending, 'adopt', pending.ref)
    const { revision, packs, events } = this.registry
    await this.save({ revision: revision + 1, packs, events: [...events, event] })
    return structuredClone(event)
  }

  async undo(target: AssetTarget, expectedChangeId?: string) {
    await this.ready()
    if (this.previews.has(targetKey(target))) {
      throw new Error('请先取消这件物品的预览。')
    }
    const current = this.active(target)
    if (expectedChangeId && current?.id !== expectedChangeId) {
      throw new Error('这件物品已换版，不能撤回别的改动。')
    }
    if (!current) {
      return null
    }
    const { revision, packs, events } = this.registry
    const result = this.stacks
      .get(targetKey(target))
      ?.findLast((item) => item !== current && this.atlases.has(packKey(item.ref)))
    const event = asEvent(current, 'undo', result?.ref ?? null)
    await this.save({ revision: revision + 1, packs, events: [...events, event] })
    return structuredClone(event)
  }

  async unload(packId: string, version: string) {
    await this.ready()
    const change = { packId, version }
    const key = packKey(change)
    const { revision, packs, events } = this.registry
    if (!packs.some((entry) => entry.active && packKey(entry) === key)) {
      return
    }
    const next = recordUnmount(key, events, this.stacks, (ref) => this.atlases.has(packKey(ref)))
    await this.save(
      {
        revision: revision + 1,
        events: next,
        packs: packs.map((item) => (packKey(item) === key ? { ...item, active: false } : item))
      },
      change
    )
  }

  history(target: AssetTarget) {
    const key = targetKey(target)
    return structuredClone(this.registry.events.filter((event) => targetKey(event.target) === key))
  }

  frame(target: AssetTarget, index = 0): AssetFrame | null {
    const preview = previewAt(this.previews.get(targetKey(target)), target)
    const current = preview ?? this.active(target)
    if (!current) {
      return null
    }
    const { ref, id } = current
    const atlas = this.atlases.get(packKey(ref))
    return displayFrame(atlas, ref, id, preview ? 'preview' : 'adopted', index)
  }

  roomLayer(roomId: string, layer: RoomLayer, index = 0): RoomLayer {
    const frame = this.frame(layerTarget(roomId, layer.id), index)
    return frame ? { ...layer, url: frame.url, rect: frame.rect, sheet: frame.sheet } : layer
  }
}
