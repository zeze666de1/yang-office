export type Box = { x: number; y: number; w: number; h: number }

export function overlap(a: Box, b: Box) {
  return (
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  )
}

export function labelOptions(
  { x, y, w, h }: Box,
  owner: Box,
  speech: boolean,
  centres: Box[] = [],
  actors?: Box[]
) {
  const { x: left, y: top, w: width, h: height } = owner
  const foot = top + height
  const above = top - h - 4
  const center = left + (width - w) / 2
  const options = [
    [x, y],
    [center, speech ? above : foot],
    [left - w - 3, y],
    [left + width + 3, y],
    [center, speech ? foot : above],
    [left - w - 3, foot - h],
    [left + width + 3, foot - h],
    [left - w - 3, above],
    [left + width + 3, above],
    [center, foot + h + 3],
    [center, above - h - 3]
  ]
  if (actors) {
    for (const r of actors) {
      if (overlap({ x, y, w, h }, r)) {
        options.push([x, r.y - h - 3], [r.x - w - 3, y], [r.x + r.w + 3, y])
      }
    }
  }
  // Slide a footplate just past the item instead of jumping a whole row in compact rooms.
  if (!speech) {
    for (const r of centres) {
      if (overlap({ x: x - 1, y: y - 1, w: w + 2, h: h + 2 }, r)) {
        options.push([r.x - w - 2, y], [r.x + r.w + 2, y])
        if (r.y + r.h + 2 - y <= r.h) {
          options.push([x, r.y + r.h + 2])
        }
      }
    }
  }
  return { above, foot, options }
}

// Keep the interaction gap around each label. Actors occupy the first boxes
// and take priority over furniture and previously placed labels.
export function nearestLabelOffset(
  { x, y, w, h }: Box,
  options: number[][],
  bounds: DOMRect,
  scale: number,
  obstacles: Box[],
  actorCount: number
): [number, number] {
  let score = Infinity
  let offset: [number, number] = [0, 0]
  for (const [u, v] of options) {
    const a = Math.max(2, Math.min(bounds.width - w - 2, u))
    const b = Math.max(2, Math.min(bounds.height - h - 2, v))
    const box = { x: a - 1, y: b - 1, w: w + 2, h: h + 2 }
    const cost =
      obstacles.reduce((sum, r, i) => sum + overlap(r, box) * (i < actorCount ? 100 : 10), 0) +
      Math.hypot(a - x, b - y)
    if (cost < score) {
      score = cost
      offset = [(a - x) / scale, (b - y) / scale]
    }
    if (cost < 1) {
      break
    }
  }
  return offset
}
