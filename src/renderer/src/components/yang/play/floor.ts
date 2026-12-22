import type { RoomLayout } from '../rooms/catalog'
import { findPath, getWalkableTiles, walkDistances, type TilePos } from './tileMap'
import type { Foot } from './types'

const cols = 90
const rows = 60
const colWidth = 100 / cols
const rowHeight = 100 / rows
const tileKey = (tile: TilePos) => `${tile.col},${tile.row}`
const feet = (tile: TilePos): Foot => [tile.col * colWidth, tile.row * rowHeight]

export const distance = (a: Foot, b: Foot) => Math.hypot((b[0] - a[0]) * 1.5, b[1] - a[1])

const empty = new Set<string>()

// Pixel Office nearestFree and Pixel Agents spotBeside, expressed in the room's 3:2 coordinates.
export function createFloor(layout: RoomLayout) {
  const surface = document.createElement('canvas').getContext('2d')!
  const polygon = new Path2D()
  layout.walkable.forEach(([x, y], i) => {
    if (i === 0) {
      polygon.moveTo(x, y)
    } else {
      polygon.lineTo(x, y)
    }
  })
  polygon.closePath()
  // Reserve a narrow stroke along the outline before shortening a four-way path at a desk corner.
  surface.lineWidth = 0.56
  surface.lineJoin = 'round'
  const inside = (x: number, y: number) => surface.isPointInPath(polygon, x, y)
  const map = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) => inside(c * colWidth, r * rowHeight))
  )
  const all = getWalkableTiles(map, empty)
  const byDistance = (point: Foot, tiles: TilePos[]) => {
    let best = tiles[0]
    let gap = Infinity
    for (const t of tiles) {
      const d = distance(point, feet(t))
      if (d < gap) {
        gap = d
        best = t
      }
    }
    return best
  }
  const entry = byDistance(layout.spawn, all)
  const reach = walkDistances(entry, map, empty)
  const open = all.filter((t) => reach.has(tileKey(t)))
  const samples = open.map(feet)
  const targets = layout.interactions.map(({ zone: [x, y, w, h] }) => [x + w / 2, y + h / 2])
  const spawn = feet(entry)
  const tileAt = (point: Foot) => {
    const col = Math.round(point[0] / colWidth)
    const row = Math.round(point[1] / rowHeight)
    return reach.has(tileKey({ col, row })) ? { col, row } : byDistance(point, open)
  }

  function place(
    target: Foot,
    taken: readonly Foot[] = [],
    clearance = 13,
    verticalScale = 1,
    reserveBadge = false
  ): Foot {
    let best = spawn
    let score = Infinity
    for (const foot of samples) {
      let gap = distance(target, foot)
      if (gap >= score) {
        continue
      }
      for (const other of taken) {
        const space = Math.hypot((foot[0] - other[0]) * 1.5, (foot[1] - other[1]) * verticalScale)
        gap += Math.max(0, clearance - space) * 10
      }
      // Keep a two-line nameplate clear of the centre of a tappable fixture on narrow screens.
      if (reserveBadge) {
        for (const [x, y] of targets) {
          const below = y - foot[1]
          const overlap = Math.min(7 - Math.abs(x - foot[0]), below + 0.5, 14.5 - below)
          gap += Math.max(0, overlap) * 10
        }
      }
      if (gap < score) {
        best = foot
        score = gap
      }
    }
    return best
  }

  function beside(target: Foot, from: Foot, others: readonly Foot[], size = 13): Foot {
    const walks = walkDistances(tileAt(from), map, empty)
    let best = from
    let score = Infinity
    for (let i = 0; i < open.length; i++) {
      const steps = walks.get(tileKey(open[i]))
      if (steps === undefined) {
        continue
      }
      const p = samples[i]
      const gap = distance(p, target)
      const horizontal = Math.abs(p[0] - target[0]) * 1.5
      let value = Math.abs(gap - size) * 3 + Math.max(0, size - horizontal) + steps * 0.095
      if (value >= score || gap < size * 0.72) {
        continue
      }
      for (const other of others) {
        value += Math.max(0, 10 - distance(p, other)) * 3
      }
      if (value < score && clear(p, target, empty)) {
        score = value
        best = p
      }
    }
    return best
  }

  function clear(from: Foot, to: Foot, blocked: Set<string>) {
    const n = Math.ceil(distance(from, to) * 3)
    for (let i = 1; i <= n; i++) {
      const x = from[0] + (to[0] - from[0]) * (i / n)
      const y = from[1] + (to[1] - from[1]) * (i / n)
      if (!inside(x, y) || surface.isPointInStroke(polygon, x, y)) {
        return false
      }
      if (blocked.size && blocked.has(`${Math.round(x / colWidth)},${Math.round(y / rowHeight)}`)) {
        return false
      }
    }
    return true
  }

  function route(
    from: Foot,
    to: Foot,
    people: readonly Foot[] = [],
    clearance = 7,
    optional = false
  ): Foot[] {
    const start = tileAt(from)
    const end = tileAt(to)
    const target = feet(end)
    const blocked = new Set<string>()
    for (const person of people) {
      const radius = Math.min(clearance, distance(from, person) - 1, distance(target, person) - 1)
      if (radius <= 0) {
        continue
      }
      for (let i = 0; i < samples.length; i++) {
        if (distance(samples[i], person) < radius) {
          blocked.add(tileKey(open[i]))
        }
      }
    }
    if (clear(from, target, blocked)) {
      return distance(from, target) < 0.02 ? [] : [target]
    }
    const path = findPath(start.col, start.row, end.col, end.row, map, blocked).map(feet)
    if (!path.length && blocked.size) {
      // Colleagues on a break can wait for a clear aisle. Required trips still get through.
      if (optional) {
        return []
      }
      // A packed aisle can still fit a sideways pass without walking through a colleague.
      return clearance > 4 ? route(from, to, people, 4) : route(from, to)
    }
    const result: Foot[] = []
    let prev = from
    let next = 0
    while (next < path.length) {
      let i = path.length - 1
      while (i > next && !clear(prev, path[i], blocked)) {
        i--
      }
      prev = path[i]
      result.push(prev)
      next = i + 1
    }
    return result
  }

  function restore(point: Foot): Foot {
    const nearest = feet(tileAt(point))
    // Mid-step positions are fractional. Keep them only when still on the reachable floor.
    return distance(nearest, point) <= 1.2 && clear(nearest, point, empty) ? point : nearest
  }

  return { route, place, restore, beside, spawn }
}
export type Floor = ReturnType<typeof createFloor>
