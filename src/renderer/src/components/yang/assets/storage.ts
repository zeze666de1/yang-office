import type { AssetEvent, AssetRef, AssetRegistration } from './types'

export type PackKey = Pick<AssetRef, 'packId' | 'version'>
export type PartGrant = AssetRegistration & { partId: string; shared: boolean }
export type PackEntry = PackKey & {
  digest: string
  active: boolean
  /** Only pre-scope packs lack grants. An empty list grants no access. */
  grants?: PartGrant[]
}
export type Registry = { revision: number; packs: PackEntry[]; events: AssetEvent[] }
export type PackChange = PackKey & { file?: Blob }

export type AssetStorage = {
  read(): Promise<Registry>
  file(key: PackKey): Promise<Blob | undefined>
  save(next: Registry, change?: PackChange): Promise<void>
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('yang.office.assets', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('registry')
      request.result.createObjectStore('packages')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export class StaleRegistry extends Error {
  constructor() {
    super('另一窗口已更新素材，请重新预览。')
  }
}

/** Refresh subscriptions when a window reopens after missing an update. */
export function watchAssets(companyId: string, refresh: () => Promise<void>) {
  if (typeof BroadcastChannel === 'undefined') {
    return undefined
  }
  const channel = new BroadcastChannel(`yang.office.assets.${companyId}`)
  channel.onmessage = () => {
    void refresh().catch(() => {
      // Retain the last readable snapshot if storage is temporarily unavailable.
    })
  }
  return channel
}

export function localStorageForAssets(companyId: string): AssetStorage {
  function key(pack: PackKey) {
    return [companyId, pack.packId, pack.version]
  }

  async function get<T>(store: string, id: IDBValidKey): Promise<T | undefined> {
    const db = await openDatabase()
    try {
      return await new Promise<T | undefined>((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).get(id)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    } finally {
      db.close()
    }
  }

  return {
    async read() {
      return (await get<Registry>('registry', companyId)) ?? { revision: 0, packs: [], events: [] }
    },
    file: (pack) => get<Blob>('packages', key(pack)),
    async save(next, change) {
      const db = await openDatabase()
      try {
        await new Promise<void>((resolve, reject) => {
          // Commit bytes and bindings together. A quota failure must leave the old version intact.
          const tx = db.transaction(['registry', 'packages'], 'readwrite')
          const registry = tx.objectStore('registry')
          const current = registry.get(companyId)
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error ?? new StaleRegistry())
          current.onsuccess = () => {
            if ((current.result?.revision ?? 0) !== next.revision - 1) {
              tx.abort()
              return
            }
            try {
              if (change) {
                const packages = tx.objectStore('packages')
                if (change.file) {
                  packages.put(change.file, key(change))
                } else {
                  packages.delete(key(change))
                }
              }
              registry.put(next, companyId)
            } catch (error) {
              tx.abort()
              reject(error)
            }
          }
        })
      } finally {
        db.close()
      }
    }
  }
}
