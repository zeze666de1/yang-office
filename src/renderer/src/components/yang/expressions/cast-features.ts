import { partFor, type Look } from './catalogue'
import { headFor } from './face-geometry'
import { expression, eyewear } from './head-surface'
import type { Art } from './hair-art'
import type { Figure, Pose } from './rig'

type Surface = CanvasRenderingContext2D
// First edition listen cells in the same 142-unit space as the mouth/collar.
// Eye centres, followed by the exposed skin outline. Keep the actor's own
// fringe out of the skin mask, especially at the asymmetric partings.
export const features = [
  [61, 65, 83, 64, 'M51 57Q68 57 75 40Q96 40 93 64L98 67L89 75L75 88L59 82L45 69Z'],
  [60, 59, 82, 57, 'M48 54L62 50L61 47L66 50L71 34Q91 31 92 55L99 57L93 67L75 82L59 76L44 67Z'],
  [62, 63, 85, 61, 'M51 55Q69 51 72 36Q88 32 95 54L101 66L91 78L74 87L57 80L45 72L46 61Z'],
  [62, 60, 84, 60, 'M52 52L67 45L65 52L80 43L94 50L100 65L89 78L73 84L55 77L45 66Z'],
  [62, 56, 83, 55, 'M50 55Q53 34 74 32L71 49L91 44L99 57L92 70L74 80L58 73L45 62Z'],
  [62, 64, 85, 64, 'M51 56Q68 55 72 38Q94 37 95 60L99 69L90 79L74 88L56 80L45 68Z'],
  [68, 66, 91, 64, 'M58 55Q73 53 76 39Q100 36 101 58L106 66L96 81L81 89L62 81L49 72L51 64Z'],
  [74, 65, 94, 65, 'M65 54L79 59L82 47Q99 45 104 65L96 79L83 86L67 81L56 71L57 63Z'],
  [63, 58, 86, 56, 'M54 48Q66 47 72 32Q91 29 96 53L100 64L89 75L76 81L57 75L46 67L46 59Z'],
  [63, 64, 86, 64, 'M53 55Q63 50 67 36L85 37L97 50L93 76L76 89L56 81L42 70L43 63Z'],
  [62, 62, 84, 61, 'M49 50L65 36L86 37L97 55L102 69L89 80L73 87L54 78L40 70L42 60Z'],
  [65, 69, 86, 69, 'M54 60L71 44Q99 45 98 70L90 83L76 92L60 85L45 75L47 64Z'],
  [62, 61, 85, 60, 'M53 51L67 46L69 54L85 39L96 55L97 68L89 77L74 83L55 76L44 69L46 62Z'],
  [62, 69, 86, 68, 'M54 60L71 54L69 63L86 50L95 60L95 77L87 85L75 91L56 84L45 73L46 68Z']
] as const

// Skin below the collar is not a palette swatch: the report, book leaves
// and cotton cuffs share these highlights. Isolate wrists in sheet space.
export const wrists = [
  'M59 111L74 97L81 101L79 108L62 121Z',
  'M39 122L59 108L70 109L59 128L39 136ZM99 128H111V140H101Z',
  'M58 141L59 127L69 117L79 119L78 130L67 140ZM100 136L101 122L109 118L116 124L111 140Z',
  'M37 121L62 116L80 118L84 133L64 141L40 140ZM83 136L97 117L110 125L108 141H89Z',
  'M49 118L57 117L77 127L73 141H50Z',
  'M66 128L80 128L80 141H66ZM78 120L93 126L102 130V141H78Z',
  'M81 126L98 121L108 125L105 141H80Z',
  'M44 123L60 111L72 102L88 110L85 122L53 138L44 132ZM107 138H118V141H107Z',
  'M39 124L46 117L58 121L55 137L40 138ZM72 133L80 122L89 125L98 132L99 141H75Z',
  'M58 132L75 121L84 124L94 132L96 141H57Z',
  'M36 132L57 123L61 121L71 125L70 141H36ZM79 127L90 122L106 131L106 141H78Z',
  'M61 137L69 122L84 123L96 132V141H61Z',
  'M29 132L42 121L61 123L71 119L76 124L71 141H30ZM98 126L112 121L117 131L114 141H98Z',
  'M54 118L61 116L73 121L70 127L55 127ZM82 122L96 117L102 121L90 128Z'
]

export function nativeFrames(id: number) {
  return id === 10 ? 'square' : id === 2 || id === 6 || id === 8 ? 'round' : 'none'
}

// The second dialogue cell shifts the eyes with the raised hand. Apply
// the same local offset when removing the native rims and fitting new ones.
export function speakerEyes(ctx: Surface, id: number, cell: Art) {
  if (cell.rect[2] === 368 && cell.rect[0] === 368) {
    if (id === 8) {
      ctx.translate(1.65, 0.55)
    } else if (id === 7) {
      ctx.translate(-2.5, 0)
    }
  }
}

export function wristMask(id: number, cell: Art) {
  if (cell.rect[2] === 368 && cell.rect[0] === 368) {
    if (id === 7) {
      return 'M44 123L60 111L72 102L88 110L85 122L53 138L44 132ZM104 115L108 90L122 82L128 92L141 88V103L120 127H106Z'
    }
    if (id === 8) {
      return 'M32 83L37 65L43 58L53 55L56 66L44 90ZM69 132L79 121L95 126L98 141H72Z'
    }
  }
  return wrists[id]
}

export function featureChange(id: number, parts?: Look) {
  const specs = parts?.glasses
  return !!(
    (parts?.hair && parts.hair !== 'original') ||
    (parts?.dye && parts.dye !== 'original') ||
    (parts?.skin && parts.skin !== 'original') ||
    (parts?.visage && parts.visage !== 'original') ||
    (specs && specs !== 'original' && !(specs === 'none' && nativeFrames(id) === 'none'))
  )
}

// Only the four inked rims need retouching. The areas inside the lenses
// (including pupils, catchlights and eyelids) come from the same source cell.
const rims: Partial<Record<number, string>> = {
  2: 'M51 62L54 63M53 63a9.2 8.8 0 1 0 18.4 0a9.2 8.8 0 1 0 -18.4 0M71 62Q74 60 78 62M78 61a8.1 8.7 0 1 0 16.2 0a8.1 8.7 0 1 0 -16.2 0M94 60L96 59',
  6: 'M57 65L59 65M59 66a9.1 8.2 0 1 0 18.2 0a9.1 8.2 0 1 0 -18.2 0M77 66Q81 64 85 66M85 64a8 8.2 0 1 0 16 0a8 8.2 0 1 0 -16 0',
  8: 'M52 59L55 59M54 58.5a9.2 9.1 0 1 0 18.4 0a9.2 9.1 0 1 0 -18.4 0M72 58Q75 56 79 58M79 56a8.7 8.9 0 1 0 17.4 0a8.7 8.9 0 1 0 -17.4 0M96 55L98 54',
  10: 'M49 60L51 60M51 57Q61 55 71 58Q72 66 68 68L56 68Q52 68 51 57M71 61Q74 59 78 61M78 58Q86 55 95 57Q94 68 90 68L80 68Q77 67 78 58M52 65L55 69M94 64L92 69'
}

export function clearFrames(ctx: Surface, id: number, changeEyes: boolean) {
  const [x, y, u, v, mask] = features[id]
  const rim = rims[id]
  if (!rim && !changeEyes) {
    return
  }
  ctx.save()
  const area = new Path2D(mask)
  if (id === 8) {
    area.rect(95, 52, 4, 5)
  }
  ctx.clip(area)
  const tone = ctx.createLinearGradient(x - 12, y, u + 10, v)
  tone.addColorStop(0, '#ec9c71')
  tone.addColorStop(0.26, '#ffc49c')
  tone.addColorStop(0.7, '#ffcca4')
  tone.addColorStop(1, '#ffbd93')
  if (rim) {
    ctx.strokeStyle = tone
    ctx.lineWidth = id === 8 ? 3.9 : 3.2
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.stroke(new Path2D(rim))
    if (id === 10 && !changeEyes) {
      ctx.lineWidth = 1.6
      ctx.stroke(new Path2D('M54 69Q62 70 69 69M79 69Q86 70 92 69'))
      // The original square rim and upper lashes touch at the inner corners.
      ctx.lineWidth = 1.65
      ctx.strokeStyle = '#301c22'
      ctx.stroke(new Path2D('M55 60Q60 56.5 68 60M80 60Q86 56.5 92 59'))
    }
  }
  if (changeEyes) {
    ctx.fillStyle = tone
    for (const [cx, cy] of [
      [x, y],
      [u, v]
    ]) {
      ctx.beginPath()
      ctx.roundRect(cx - 10, cy - 16, 20, 23, 6)
      ctx.fill()
    }
  }
  ctx.restore()
}

export function chosenEyes(ctx: Surface, figure: Figure, pose: Pose, id: number) {
  const p = headFor(figure)
  const [x, y, u, v] = features[id]
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - 10, y - 17, 20, 24)
  ctx.rect(u - 10, v - 17, 20, 24)
  ctx.clip()
  ctx.translate(x, y)
  ctx.scale((u - x) / (p.far.x - p.near.x), 1)
  ctx.translate(-p.near.x, -p.near.y)
  expression(ctx, p, pose)
  ctx.restore()
}

// A manually selected brow sits behind the original gold/black rims.
// Reuse their exact ink, not a second, generic pair of spectacles.
const extracted = new WeakMap<CanvasImageSource, Map<number, HTMLCanvasElement>>()
function originalRims(ctx: Surface, id: number, cell: Art) {
  const rim = rims[id]
  if (!rim) {
    return
  }
  let pool = extracted.get(cell.image)
  if (!pool) {
    pool = new Map()
    extracted.set(cell.image, pool)
  }
  let layer = pool.get(id)
  if (!layer) {
    layer = document.createElement('canvas')
    const size = cell.rect[2]
    layer.width = layer.height = size
    const brush = layer.getContext('2d')
    if (!brush) {
      return
    }
    brush.scale(size / 142, size / 142)
    brush.lineWidth = id === 8 ? 3.25 : 2.4
    brush.lineJoin = brush.lineCap = 'round'
    brush.stroke(new Path2D(rim))
    brush.globalCompositeOperation = 'source-in'
    // Both columns share this cache. Always sample the centred, unobscured
    // pair of rims, even when the first visible pose is touching a lens.
    const rect = id === 8 ? ([0, cell.rect[1], size, size] as const) : cell.rect
    brush.drawImage(cell.image, ...rect, 0, 0, 142, 142)
    pool.set(id, layer)
  }
  ctx.drawImage(layer, 0, 0, 142, 142)
}

export function placeFrames(
  ctx: Surface,
  figure: Figure,
  id: number,
  art: Art | undefined,
  cell: Art
) {
  const [x, y, u, v] = features[id]
  if (art) {
    ctx.drawImage(art.image, ...art.rect, x - 15, y - 13, u - x + 27, 24)
    return
  }
  const chosen = partFor('glasses', figure.parts?.glasses)?.id
  if (!chosen || chosen === 'original') {
    originalRims(ctx, id, cell)
    return
  }
  const style = chosen
  if (style === 'none') {
    return
  }
  const p = headFor(figure)
  const ry = style === 'square' ? 6.9 : 8.9
  ctx.save()
  const skin = figure.parts?.skin
  if (skin === 'chestnut' || skin === 'cacao' || skin === 'ochre') {
    // Keep gold legible on a warm complexion without widening the rims.
    ctx.globalCompositeOperation = style === 'round' ? 'screen' : 'multiply'
  }
  eyewear(
    ctx,
    {
      ...p,
      ear: { x: x - 15, y: y + 1.8 },
      center: (x + u) / 2,
      near: { ...p.near, frame: { x, y, rx: 9.45, ry } },
      far: { ...p.far, frame: { x: u, y: v, rx: 8.75, ry } }
    },
    style === 'square'
  )
  ctx.restore()
}
