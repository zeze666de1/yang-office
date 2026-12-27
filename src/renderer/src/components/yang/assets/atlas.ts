import { decodeBase64Bytes } from '@/lib/base64-bytes'
import { readPngDimensions } from '../../../../../shared/file-preview/raster-image-dimensions'
import {
  maxAssetPackBytes,
  maxAssetPngBytes,
  parseAssetPack,
  type AssetPack
} from '../../../../../shared/yang-asset-pack'
import { packKey } from './bindings'
import type { AssetStorage, PackEntry } from './storage'
import type { AssetFrame, AssetPart, AssetRef } from './types'

export type Atlas = {
  digest: string
  url: string
  sheet: readonly [number, number]
  parts: AssetPart[]
  frames: Map<string, AssetPack['parts'][number]['frames']>
}

export async function loadMounts(
  storage: AssetStorage,
  entries: readonly PackEntry[],
  current: ReadonlyMap<string, Atlas>
) {
  const fresh = new Map<string, Atlas>()
  const mounted = new Set<string>()
  for (const entry of entries) {
    if (!entry.active) {
      continue
    }
    const key = packKey(entry)
    mounted.add(key)
    if (!current.has(key)) {
      const atlas = await restoreAtlas(storage, entry)
      if (atlas) {
        fresh.set(key, atlas)
      }
    }
  }
  return { fresh, mounted }
}

async function restoreAtlas(storage: AssetStorage, entry: PackEntry) {
  try {
    const file = await storage.file(entry)
    if (file) {
      const atlas = await decodeAtlas(file)
      if (atlas.digest === entry.digest && packKey(atlas.parts[0]) === packKey(entry)) {
        return atlas
      }
      URL.revokeObjectURL(atlas.url)
    }
  } catch {
    // Leave the registry untouched so the original file can repair a damaged mount.
  }
  return undefined
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function displayFrame(
  atlas: Atlas | undefined,
  ref: AssetRef,
  changeId: string,
  state: AssetFrame['state'],
  index: number
): AssetFrame | null {
  const frames = atlas?.frames.get(ref.partId)
  if (!atlas || !frames) {
    return null
  }
  const frame = frames[Number.isSafeInteger(index) && index > 0 ? index % frames.length : 0]
  return {
    ref: { ...ref },
    changeId,
    state,
    url: atlas.url,
    sheet: atlas.sheet,
    rect: frame.rect,
    durationMs: frame.durationMs
  }
}

function checkSize(file: Blob) {
  if (!file.size || file.size > maxAssetPackBytes) {
    throw new Error('素材包为空或超过 10 MiB。')
  }
}

/** A picked File can reference the user's original path. Retain only an independent byte copy. */
export async function localCopy(file: Blob) {
  checkSize(file)
  return new Blob([await file.arrayBuffer()], { type: 'application/json' })
}

/** Only expose the validated PNG to CSS/Pixi. The supplied file never becomes a URL. */
export async function decodeAtlas(file: Blob): Promise<Atlas> {
  checkSize(file)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const pack = parseAssetPack(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  const { packId, version, width, height, author, license } = pack
  const png = decodeBase64Bytes(pack.png)
  const size = readPngDimensions(png)
  if (
    !size ||
    size.width !== width ||
    size.height !== height ||
    png.length > maxAssetPngBytes ||
    (await digest(png)) !== pack.sha256
  ) {
    throw new Error('图集的大小、尺寸或校验值不符。')
  }
  const image = new Blob([png], { type: 'image/png' })
  const decoded = await createImageBitmap(image)
  try {
    if (decoded.width !== width || decoded.height !== height) {
      throw new Error('图集解码后的尺寸不符。')
    }
  } finally {
    decoded.close()
  }
  return {
    digest: await digest(new TextEncoder().encode(JSON.stringify(pack))),
    sheet: [width, height],
    parts: pack.parts.map(({ partId, kind, slot, label, frames }) => ({
      packId,
      version,
      author,
      source: pack.source,
      sha256: pack.sha256,
      license,
      partId,
      kind,
      slot,
      label,
      frames: frames.length
    })),
    frames: new Map(pack.parts.map((part) => [part.partId, part.frames])),
    url: URL.createObjectURL(image)
  }
}
