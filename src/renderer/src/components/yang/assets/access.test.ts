import { expect, it } from 'vitest'
import { availableParts, partAccess, registerAtlas, sharePart } from './access'
import type { Atlas } from './atlas'
import { packKey } from './bindings'
import type { Registry } from './storage'
import type { AssetPart, AssetTarget } from './types'

it('keeps grants per part and version through duplicate imports and independent mixed-pack use', async () => {
  const registry: Registry = { revision: 0, packs: [], events: [] }
  const catalog = { companyId: 'company', registry, atlases: new Map<string, Atlas>() }
  const base = {
    packId: 'sample',
    version: '1',
    author: 'Studio',
    license: 'MIT',
    sha256: 'a'.repeat(64),
    frames: 1
  }
  const hair: AssetPart = { ...base, partId: 'curl', label: 'Curl', kind: 'hair', slot: 'hair' }
  const fringe = { ...hair, partId: 'fringe' }
  const desk: AssetPart = { ...base, partId: 'wood', label: 'Oak', kind: 'furniture', slot: 'desk' }
  const lamp: AssetPart = { ...base, partId: 'blue', label: 'Lamp', kind: 'object', slot: 'lamp' }
  const owner = { botId: 'owner', part: 'hair' }
  const peer = { botId: 'peer', part: 'hair' }
  const table = { roomId: 'one', instanceId: 'desk-A', slot: 'desk' }
  const light = { roomId: 'one', instanceId: 'lamp-A', slot: 'lamp' }

  async function load(target: AssetTarget, version = '1') {
    const parts = [desk, lamp, hair, fringe].map((part) => ({ ...part, version }))
    const atlas: Atlas = { parts, frames: new Map(), digest: version, sheet: [1, 1], url: '' }
    return registerAtlas(catalog, atlas, new Blob(), { target }, async (next, change, mount) => {
      catalog.registry = next
      if (change && mount) {
        catalog.atlases.set(packKey(change), mount)
      }
    })
  }

  expect(await load(table)).toEqual([desk])
  expect(await load(light)).toEqual([lamp])
  expect(partAccess(catalog, { ...table, roomId: 'two' }, desk)).toBe('private')
  expect(await load(owner)).toEqual([hair, fringe])
  expect(await load(peer)).toEqual([])
  expect(availableParts(catalog, 'hair')).toEqual([])
  expect(() => sharePart(catalog, peer, hair, true)).toThrow()
  const shared = sharePart(catalog, owner, hair, true)
  if (!shared) {
    throw new Error('Missing sharing update')
  }
  catalog.registry = shared
  expect(availableParts(catalog, 'hair', peer)).toEqual([hair])
  expect(partAccess({ ...catalog, companyId: 'elsewhere' }, peer, hair)).toBe('denied')
  await load(owner, '2')
  expect(partAccess(catalog, peer, { ...hair, version: '2' })).toBe('denied')
  const revoked = sharePart(catalog, owner, hair, false)
  if (!revoked) {
    throw new Error('Missing revocation')
  }
  catalog.registry = revoked
  expect(await load(peer)).toEqual([])
  expect(partAccess(catalog, owner, hair)).toBe('private')
})
