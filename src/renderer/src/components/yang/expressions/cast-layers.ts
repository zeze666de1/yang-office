import { partFor } from './catalogue'
import { nativeHair, portraitMask, stanceEyes, type CastCut } from './audit-cast'
import { motionFeatures, type CastMove } from './audit-motion'
import { fitHair, headFor } from './face-geometry'
import { hairLayer, material } from './materials'
import type { Art } from './hair-art'
import {
  chosenEyes,
  clearFrames,
  features,
  nativeFrames,
  placeFrames,
  speakerEyes,
  wristMask
} from './cast-features'
import type { Figure, Pose } from './rig'

type Surface = CanvasRenderingContext2D
const cache = new WeakMap<CanvasImageSource, Map<string, HTMLCanvasElement>>()
function tone(hex?: string) {
  return hex && [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
}

export function tint(
  ctx: Surface,
  figure: Figure,
  id: number,
  hands: string,
  outline?: Path2D,
  move?: CastMove
) {
  const skin = tone(partFor('skin', figure.parts?.skin)?.swatch)
  const dye = tone(partFor('dye', figure.parts?.dye)?.swatch)
  if (!skin && !dye) {
    return
  }
  const w = ctx.canvas.width
  const img = ctx.getImageData(0, 0, w, w)
  const a = img.data
  const mask = outline && portraitMask(ctx, id, outline, hands, move)
  const mid = mask
    ? [104, 101, 204, 94, 91, 98, 94, 83, 105, 136, 75, 101, 91, 93][id]
    : id === 10
      ? 72
      : 181
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) {
      continue
    }
    const r = a[i],
      g = a[i + 1],
      b = a[i + 2]
    const light = r * 0.3 + g * 0.5 + b * 0.2
    if (light < 28) {
      continue
    }
    const y = (Math.floor(i / 4 / w) * 142) / w
    const metal = g > b * 1.62 && r > 154
    const flesh = r > 95 && r > g + 6 && g > b && g < b * 1.66 && g > r * 0.44
    const face = mask && mask[i + 1] > 120
    // On the paired bangs sheet the gold is hair, not jewellery.
    // Leave the cream bow and its warm folds undyed.
    const hair = !mask
      ? !(id === 11 && b > 137 && g > b * 1.05 && r - g < 57)
      : mask[i] > 120 &&
        !metal &&
        !(id === 13 && y < 50) &&
        !(id === 12 && r > b) &&
        !(id === 3 && y < 40 && r > b) &&
        !(id === 11 && y < 55 && g > 145 && r > b)
    const hands = mask && mask[i + 2] > 120 && r - b > 33
    const palm = hands && (id === 7 || id === 8) && b > 54 && r > g + 8 && g > b && g < b * 1.93
    const color = face || hands ? (flesh || palm) && skin : hair && dye
    if (!color) {
      continue
    }
    const level = face || hands ? light / 211 : Math.max(0, (light - 22) / (mid - 15))
    const shine =
      face || hands
        ? Math.max(0, level - 1) * 0.68
        : Math.max(0, (light - mid) / (265 - mid)) * 0.82
    for (let c = 0; c < 3; c++) {
      const target = color[c] * Math.min(1, level) + (255 - color[c]) * shine
      a[i + c] = target * 0.95 + a[i + c] * 0.05
    }
  }
  ctx.putImageData(img, 0, 0)
}

// Only cache source-sheet retouches. User-installed artwork and animated
// expressions are composited live and never enter this shared cache.
function retouched(
  figure: Figure,
  id: number,
  cell: Art,
  outline: Path2D | undefined,
  remove: boolean,
  eyes: boolean,
  move?: CastMove
): Art {
  const { skin, dye } = figure.parts ?? {}
  if ((move || (!eyes && !remove)) && !skin && !dye) {
    return cell
  }
  const key = [id, cell.rect.join(','), outline && skin, dye, remove, eyes, !!move].join('|')
  let pool = cache.get(cell.image)
  if (!pool) {
    pool = new Map()
    cache.set(cell.image, pool)
  }
  const w = outline ? cell.rect[2] : 368
  const rect = [0, 0, w, w] as const
  const hit = pool.get(key)
  if (hit) {
    return { image: hit, rect }
  }
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = w
  const ctx = sheet.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return cell
  }
  ctx.drawImage(cell.image, ...cell.rect, 0, 0, w, w)
  ctx.scale(w / 142, w / 142)
  if (!move && (remove || eyes)) {
    ctx.save()
    if (id === 2 && w === 418) {
      stanceEyes(ctx)
    }
    speakerEyes(ctx, id, cell)
    clearFrames(ctx, id, eyes)
    ctx.restore()
  }
  tint(ctx, figure, id, wristMask(id, cell), outline, move)
  if (pool.size >= 18) {
    pool.delete(pool.keys().next().value!)
  }
  pool.set(key, sheet)
  return { image: sheet, rect }
}

// Trim just inside the painted fringe when a different parting is fitted.
// Below the brow line the original lashes, cheeks and chin remain intact.
const fringe = [
  'M48 59Q69 59 76 42L91 50L95 62',
  'M48 55L61 51L64 52Q72 50 72 37L88 43L93 56',
  'M49 56Q68 57 73 38L89 44L96 58',
  'M50 55L65 50L64 54Q73 53 81 43L92 50L95 58',
  'M52 48L66 39L69 44L69 50L83 47L91 46L96 55',
  'M49 58Q69 59 73 41L90 48L95 59',
  'M56 57Q71 58 77 41L94 49L102 61',
  'M60 62L66 55L87 61L89 51L98 55L103 65',
  'M50 55L55 49Q69 45 72 35L92 44L97 56',
  'M51 57L66 43L86 42L95 57',
  'M48 54L61 43L89 44L97 56',
  'M53 63L70 48L89 51L97 63',
  'M50 57L65 49L64 56L74 54L86 43L95 56',
  'M49 65L68 56L66 64Q75 63 87 52L96 65'
]
function chosenHair(figure: Figure, hair: number) {
  const dye = figure.parts?.dye
  if (
    (hair === 10 || hair === 11) &&
    partFor('dye', dye)?.swatch &&
    dye !== (hair === 10 ? 'ink' : 'amber')
  ) {
    const paired = hairLayer(hair)
    if (paired) {
      return retouched(figure, hair, paired, undefined, false, false)
    }
  }
  return hairLayer(hair, dye) ?? material('caps', hair, dye)
}

function restyle(ctx: Surface, figure: Figure, id: number, cell: Art, own?: Art, cut?: CastCut) {
  const hair = partFor('hair', figure.parts?.hair)?.index
  const wig = own ?? (hair !== undefined && chosenHair(figure, hair))
  if (!wig) {
    return false
  }
  if (cut) {
    nativeHair(ctx, figure, cell, wig, own ? 0 : hair!, cut)
    return true
  }
  const [x, y, u, v] = features[id]
  const center = (x + u) / 2
  const p = headFor(figure, figure.fitManner)
  const rect = fitHair(p, own ? 0 : hair!)
  const left = center + rect.x - p.center + (hair === 11 && !own ? 13 : 0)
  const top = y + rect.y - p.eyeY - 2
  const trim = Math.max(0, 2 - top)
  ctx.save()
  const paint = () => {
    ctx.save()
    if (!own && hair === 10) {
      ctx.translate(left * 2 + rect.w, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(wig.image, ...wig.rect, left, top + trim, rect.w, rect.h - trim)
    ctx.restore()
  }
  if (!own && (hair === 10 || hair === 11)) {
    // The short cut and the bow have open temples. Fill behind the art
    // so the scene does not show through between the ear and the fringe.
    ctx.beginPath()
    ctx.ellipse(center - 4, y - 9, 27, 24, 0, 0, Math.PI * 2)
    ctx.fillStyle =
      partFor('dye', figure.parts?.dye)?.swatch ?? (hair === 10 ? '#27233b' : '#804829')
    ctx.fill()
  }
  paint()
  ctx.beginPath()
  ctx.ellipse(center - 1, y - 6, 22, 24, 0, 0, Math.PI * 2)
  ctx.fillStyle = partFor('skin', figure.parts?.skin)?.swatch ?? '#ffcca4'
  ctx.fill()
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x - 11, y - 10)
  ctx.quadraticCurveTo(center, y - 20, u + 9, v - 12)
  ctx.lineTo(u + 9, v + 4)
  ctx.quadraticCurveTo(u + 9, v + 15, center + 4, y + 24)
  ctx.lineTo(center - 5, y + 24)
  ctx.quadraticCurveTo(x - 14, y + 15, x - 11, y - 10)
  ctx.clip()
  ctx.clip(new Path2D(`${fringe[id]}V100H42Z`))
  ctx.drawImage(cell.image, ...cell.rect, 0, 0, 142, 142)
  ctx.restore()
  ctx.beginPath()
  ctx.rect(-30, -50, 200, 200)
  ctx.moveTo(x - 10, y + 4)
  ctx.lineTo(x - 9, y - 10)
  ctx.quadraticCurveTo(center, y - 16, u + 8, v - 11)
  ctx.lineTo(u + 9, v + 4)
  ctx.lineTo(center + 5, y + 24)
  ctx.lineTo(center - 6, y + 24)
  ctx.closePath()
  ctx.clip('evenodd')
  paint()
  ctx.restore()
  return true
}

export function castLayers(
  ctx: Surface,
  figure: Figure,
  pose: Pose,
  id: number,
  cell: Art,
  outline: Path2D,
  ownHair: Art | undefined,
  ownFrames: Art | undefined,
  speech: Art | undefined,
  mouth: readonly number[],
  cut?: CastCut
) {
  const { glasses, visage } = figure.parts ?? {}
  const eyes = !!visage && visage !== 'original' && !!partFor('visage', visage)
  const overlay = eyes || !!ownFrames || (!!glasses && glasses !== 'original')
  const remove = overlay && nativeFrames(id) !== 'none'
  // A standalone change of frames should leave every other pixel untouched.
  // Avoid resampling the whole sheet to erase a rim in a small eye region.
  const direct =
    overlay &&
    !ownHair &&
    !partFor('dye', figure.parts?.dye)?.swatch &&
    !partFor('skin', figure.parts?.skin)?.swatch &&
    partFor('hair', figure.parts?.hair)?.index === undefined
  const base =
    direct || cut?.portrait ? cell : retouched(figure, id, cell, outline, remove, eyes, cut?.move)
  const restyled = restyle(ctx, figure, id, base, ownHair, cut)
  if (!restyled) {
    ctx.drawImage(base.image, ...base.rect, 0, 0, 142, 142)
  }
  if (cut?.move) {
    if (overlay) {
      motionFeatures(ctx, figure, pose, cut.move, eyes, ownFrames, restyled ? undefined : base)
    }
    return
  }
  if (cut?.standing) {
    stanceEyes(ctx)
  }
  if (overlay) {
    ctx.save()
    speakerEyes(ctx, id, cell)
    if (direct && (remove || eyes)) {
      clearFrames(ctx, id, eyes)
    }
    if (eyes) {
      chosenEyes(ctx, figure, pose, id)
    }
    placeFrames(ctx, figure, id, ownFrames, cut?.ink ?? cell)
    ctx.restore()
  }
  if (speech) {
    const art = retouched(figure, id, speech, outline, false, false)
    ctx.save()
    ctx.beginPath()
    const pause = id === 8 && cell.rect[0] === 368
    const x = pause ? 78.3 : mouth[0]
    ctx.ellipse(x, mouth[1], pause ? 9.3 : 7.5, pause ? 6 : 5.5, 0, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(art.image, ...art.rect, 0, 0, 142, 142)
    ctx.restore()
  }
}
