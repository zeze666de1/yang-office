import * as z from 'zod'

// Align with readFrozenText (DOC_PREVIEW_MAX_TEXT_BYTES), a Node-only module.
export const maxAssetPackBytes = 10 * 1024 * 1024
export const maxAssetPngBytes = 8 * 1024 * 1024

/** The Windows authoring tool and renderer accept the same data-only wire format. */
export function parseAssetPack(input: unknown) {
  const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/)
  const text = z.string().trim().min(1).max(160)
  const offset = z.int().nonnegative()
  const edge = z.int().min(1).max(4096)
  const frame = z.strictObject({
    rect: z.tuple([offset, offset, edge, edge]),
    durationMs: z.int().min(16).max(60000).default(150)
  })
  const part = z.strictObject({
    partId: id,
    label: text,
    kind: z.enum(['furniture', 'object', 'style', 'hair', 'outfit', 'accessory', 'action']),
    slot: id,
    frames: z.array(frame).min(1).max(256)
  })
  const manifest = z.strictObject({
    format: z.literal('yang-office-assets-v1'),
    packId: id,
    version: id,
    author: text,
    source: z.string().trim().min(1).max(2048).optional(),
    license: z.string().trim().min(1).max(16384),
    width: edge,
    height: edge,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    png: z.string().min(32).max(maxAssetPackBytes).base64(),
    parts: z.array(part).min(1).max(256)
  })
  const result = manifest.safeParse(input)
  if (!result.success) {
    throw new Error('素材包格式错误，请检查版本、图集和部件清单。')
  }
  const { parts, width, height } = result.data
  if (new Set(parts.map((piece) => piece.partId)).size !== parts.length) {
    throw new Error('同一版内的部件编号不能重复。')
  }
  for (const piece of parts) {
    for (const {
      rect: [x, y, w, h]
    } of piece.frames) {
      if (x + w > width || y + h > height) {
        throw new Error('部件的取图范围超出了图集。')
      }
    }
  }
  return result.data
}

export type AssetPack = ReturnType<typeof parseAssetPack>
