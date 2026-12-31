import type { RoomLayout } from '../rooms/catalog'
import type { Foot, PlayItem, Zone } from './types'
import { pieceKinds, pieceSize } from '../rooms/modules'
import { zoneFor } from '../space/geometry'
import type { Piece, SpaceLayout } from '../space/types'

export type Fixture = {
  id: string
  label: string
  stand: Foot
  zone: Zone
  item?: PlayItem
  piece?: Piece
}

const preferred = {
  art: /frame|wall|lightbox|easel|poster|palette|display/,
  file: /mail|receipt|cabinet|files|version|lightbox|model|shelf/,
  project: /model|project|board|plan|desk|roster/,
  book: /shelf|book|index|library|case/,
  mail: /mail|bell|keys|receipt|post/,
  tool: /tools|rack|bench|parts|measure|arm|equip/
}

function objects(space: SpaceLayout) {
  const spots = new Map<string, Fixture>()
  for (const piece of space.plan.pieces) {
    const stand = space.visits.get(piece.instanceId)
    if (!stand || pieceSize(piece.kindId).mount === 'rug') {
      // Rugs must not swallow floor clicks. The studio still exposes them for editing.
      continue
    }
    const anchor = space.anchors.get(piece.instanceId)
    const label =
      space.layout.interactions.find((s) => s.id === anchor)?.label ??
      pieceKinds.find((k) => k.id === piece.kindId)?.label ??
      piece.kindId
    const id = `piece/${piece.instanceId}`
    spots.set(id, { id, label, piece, stand, zone: zoneFor(piece) })
  }
  return spots
}

export function furniture(
  layout: RoomLayout,
  items: readonly PlayItem[] = [],
  space?: SpaceLayout
) {
  const fixtures = space
    ? objects(space)
    : new Map<string, Fixture>(layout.interactions.map((spot) => [spot.id, spot]))
  const fallback: Fixture = {
    id: 'entry',
    label: '',
    stand: layout.spawn,
    zone: [40, 81, 20, 12]
  }
  const counts = new Map<string, number>()
  const spacing = 7
  for (const item of items) {
    const desk =
      item.kind === 'tool' && item.anchor?.startsWith('piece/')
        ? fixtures.get(item.anchor)
        : undefined
    const anchor =
      desk ??
      layout.interactions.find((s) => s.id === (item.anchor ?? item.id)) ??
      layout.interactions.find((s) => preferred[item.kind].test(s.id)) ??
      layout.interactions[0] ??
      (space && fallback)
    if (!anchor) {
      continue
    }
    const offset = counts.get(anchor.id) ?? 0
    counts.set(anchor.id, offset + 1)
    const [x, y, w, h] = anchor.zone
    // Keep the original frame or inbox clickable around its contents.
    const width = Math.min(item.kind === 'art' ? 7 : 5.5, w * 0.72)
    const height = Math.min(item.kind === 'art' ? 9 : 7, h * 0.72)
    const stamp = item.kind === 'mail' && anchor.id === 'mail'
    const cx = x + w * (stamp ? 0.94 : 0.5)
    // Keep the centre and equipment clear, even when a shortcut follows a narrow desk.
    const cy = desk ? y + h - height / 2 : y + h * (stamp ? 0.08 : 0.5)
    const dx =
      offset % 3 === 0 ? (desk || w >= 16 ? w * 0.25 : 0) : (offset % 3 === 1 ? 1 : -1) * spacing
    const dy = Math.floor(offset / 3) * 9
    const zone: Zone = [
      Math.max(1, Math.min(99 - width, cx + dx - width / 2)),
      Math.max(2, Math.min(98 - height, cy + (cy > 55 ? -dy : dy) - height / 2)),
      width,
      height
    ]
    fixtures.set(item.id, {
      id: item.id,
      label: item.label,
      item,
      stand: item.stand ?? anchor.stand,
      zone: item.zone ?? zone
    })
  }
  const all = [...fixtures.values()]
  for (const pin of all) {
    const { item } = pin
    if (item?.kind !== 'file' || !item.anchor || item.zone) {
      continue
    }
    const host = all.find((s) =>
      s.piece ? space?.anchors.get(s.piece.instanceId) === item.anchor : s.id === item.anchor
    )
    if (!host) {
      continue
    }
    const [x, y, w, h] = pin.zone
    const [ax, ay, aw, ah] = host.zone
    const centre = x + w / 2
    if (Math.abs(ax + aw / 2 - centre) > w / 2 || Math.abs(ay + ah / 2 - y - h / 2) > h / 2) {
      continue
    }
    const side = pin.stand[0] > centre || (pin.stand[0] === centre && centre > 50) ? -1 : 1
    const parent = host.piece?.parentId && fixtures.get(`piece/${host.piece.parentId}`)
    const edge = (aw + w) / 2
    // A stamp sits on the desk. Keep its file on the same surface.
    const options = parent
      ? [
          [x, ay + ah + 1],
          [x, ay - h - 1]
        ]
      : [
          [x + side * edge, y],
          [x - side * edge, y],
          [x + side * spacing, y],
          [x - side * spacing, y]
        ]
    // Leave room for the file count on the right.
    const [l, t, width, height] = parent ? parent.zone : [1, 2, 97, 96]
    for (const [left, top] of options) {
      if (left < l || left + w > l + width || top < t || top + h > t + height) {
        continue
      }
      const blocked = all.some((s) => {
        if (s === pin || s === host || s === parent) {
          return false
        }
        const [a, b, c, d] = s.zone
        // Project markers can move right by 120% of their width in ObjectSpot.
        const right = a + c + (s.item?.kind === 'project' ? c * 1.2 : 0)
        return left < right && left + w > a && top < b + d && top + h > b
      })
      if (!blocked) {
        pin.zone = [left, top, w, h]
        break
      }
    }
  }
  return all
}

export function imagePreview(source?: string) {
  if (!source) {
    return undefined
  }
  if (/^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i.test(source)) {
    return source
  }
  try {
    const url = new URL(source, window.location.href)
    if (
      (url.protocol === 'blob:' || /^https?:$/.test(url.protocol)) &&
      url.origin === window.location.origin
    ) {
      return source
    }
    if (url.protocol === 'file:' && !url.hostname && window.location.protocol === 'file:') {
      return source
    }
  } catch {
    return undefined
  }
  return undefined
}
