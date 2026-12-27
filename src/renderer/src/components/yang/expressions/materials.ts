import { cuts, urls, type Material, type Rect } from './slices'
import workingParts from '../../../../../../resources/yang/expressions/working-parts.png'
import rpgBangs from '../../../../../../resources/yang/expressions/rpg-bangs.png'
import rpgActions from '../../../../../../resources/yang/expressions/rpg-actions.png'
import rpgOutfits from '../../../../../../resources/yang/expressions/rpg-outfits.png'
import rpgHair from '../../../../../../resources/yang/expressions/rpg-hair.png'
import { partFor } from './catalogue'
import { hairArt, type Art } from './hair-art'
import { loadHairAtlas } from './mini-hair'
import { sheets } from '../scene/art'
import { actionUrls, expressionKeys, portraitArt, type ExpressionArt } from './index'
import type { AssetFrame } from '../assets/types'

const pictures = new Map<string, HTMLImageElement>()
const loading = new Map<string, Promise<void>>()
const painted = new Map<string, Art>()

// Native-size samples in urls/cuts order, before any palette or alpha edits.
// The original rects still define all garment, neck and hand anchors.
const originalSheets = new Set(
  expressionKeys.flatMap((key) => [portraitArt(key, 'listen').url, portraitArt(key, 'work').url])
)
const illustrated = [
  rpgHair,
  rpgOutfits,
  rpgActions,
  rpgBangs,
  ...originalSheets,
  ...sheets,
  ...actionUrls.slice(0, 3)
]

export function portraitSheet(art: ExpressionArt) {
  const sheet = pictures.get(art.url)
  return sheet?.naturalWidth === art.width && sheet.naturalHeight === art.height ? sheet : undefined
}

export const uniforms = [
  { rect: [129, 27, 182, 391], neck: 221 },
  { rect: [526, 27, 273, 392], neck: 665 },
  { rect: [1004, 80, 217, 339], neck: 1074 },
  { rect: [1449, 27, 202, 391], neck: 1530 },
  { rect: [93, 465, 233, 404], neck: 219 },
  { rect: [485, 465, 325, 404], neck: 670 },
  { rect: [962, 517, 279, 352], neck: 1074 },
  { rect: [1410, 465, 250, 404], neck: 1537 },
  { rect: [128, 25, 266, 394], neck: 215 },
  { rect: [527, 61, 258, 358], neck: 595 },
  { rect: [955, 25, 303, 394], neck: 1103 },
  { rect: [1432, 25, 212, 391], neck: 1539 },
  { rect: [91, 463, 304, 408], neck: 214 },
  { rect: [500, 506, 287, 365], neck: 596 },
  { rect: [926, 466, 346, 403], neck: 1098 },
  { rect: [1412, 465, 236, 401], neck: 1540 }
] satisfies { rect: Rect; neck: number }[]
const firstCell = new Map<Material, number>()
const columns = 16
const cellSize = 96
let cells = 0
for (const layer of Object.keys(urls).filter((key): key is Material => Object.hasOwn(urls, key))) {
  firstCell.set(layer, cells)
  cells += cuts[layer].length
}

export function prepareArt(src: string) {
  let pending = loading.get(src)
  if (!pending) {
    const image = new Image()
    if (src !== rpgHair) {
      image.src = src
    }
    pending = (src === rpgHair ? loadHairAtlas(src, image) : image.decode())
      .then(() => {
        pictures.set(src, image)
        if (pictures.size > 48) {
          const stale = [...pictures.keys()].find(
            (url) =>
              url !== workingParts &&
              !illustrated.includes(url) &&
              !Object.values(urls).includes(url)
          )
          if (stale) {
            pictures.delete(stale)
          }
        }
      })
      .finally(() => loading.delete(src))
    loading.set(src, pending)
  }
  return pending
}

export async function prepareParts() {
  await Promise.all([
    loadOriginals(),
    ...illustrated.filter((src) => !pictures.has(src)).map((src) => prepareArt(src).catch(() => {}))
  ])
}

async function loadOriginals() {
  if (pictures.has(workingParts)) {
    return
  }
  try {
    await prepareArt(workingParts)
    const sample = pictures.get(workingParts)
    if (
      sample?.naturalWidth === columns * cellSize &&
      sample.naturalHeight === Math.ceil(cells / columns) * cellSize
    ) {
      return
    }
    pictures.delete(workingParts)
  } catch {
    // Older installations may have just the original full-resolution sheets.
  }
  await Promise.allSettled(
    Object.values(urls)
      .filter((url) => !pictures.has(url))
      .map(prepareArt)
  )
}

export function preparingParts() {
  return (
    loading.has(workingParts) ||
    illustrated.some((url) => loading.has(url)) ||
    (loading.size > 0 && Object.values(urls).some((url) => loading.has(url)))
  )
}

export function installedArt(frame: AssetFrame): Art | undefined {
  const image = pictures.get(frame.url)
  if (image && image.naturalWidth === frame.sheet[0] && image.naturalHeight === frame.sheet[1]) {
    return { image, rect: frame.rect }
  }
  return undefined
}

export function hairLayer(index: number, dye?: string) {
  return hairArt(
    pictures.get(index === 10 || index === 11 ? rpgBangs : rpgHair),
    index,
    dye,
    painted
  )
}

// Pixel Agents' per-part tint cache, with continuous alpha and metal protected in the original artwork.
export function material(
  layer: Material | 'uniform',
  index: number,
  dye?: string,
  hands?: string
): Art | undefined {
  const sample = layer === 'uniform' ? undefined : pictures.get(workingParts)
  const image =
    sample ??
    pictures.get(layer === 'uniform' ? (index < 8 ? rpgOutfits : rpgActions) : urls[layer])
  const rect = layer === 'uniform' ? uniforms[index]?.rect : cuts[layer][index]
  if (!image || !rect) {
    return
  }
  const hair = layer === 'caps' || layer === 'reverse'
  const suit =
    layer === 'uniform' ||
    layer === 'calm' ||
    layer === 'lap' ||
    layer === 'reach' ||
    layer === 'motion' ||
    layer === 'stride' ||
    layer === 'offer' ||
    layer.endsWith('Wear')
  const swatch = dye && partFor(hair ? 'dye' : suit ? 'fabric' : 'skin', dye)?.swatch
  const skin = suit && hands && partFor('skin', hands)?.swatch
  const key = [layer, index, swatch, skin].join('.')
  const hit = painted.get(key)
  if (hit) {
    return hit
  }
  const [x, y, w, h] = rect
  // Sample each component at the game's working density. Finer grids preserve the
  // iris and frame rim. Large garments share a coarser, continuous silhouette.
  const eyes = layer === 'portraits' && index >= 4 && index <= 11
  const edge =
    layer === 'uniform'
      ? 170
      : suit
        ? 95
        : hair
          ? 62
          : eyes
            ? 28
            : layer === 'portraits'
              ? 42
              : layer === 'features'
                ? 10
                : layer === 'pins'
                  ? 16
                  : 36
  const width = Math.max(1, Math.round((w * edge) / Math.max(w, h)))
  const height = Math.max(1, Math.round((h * edge) / Math.max(w, h)))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const cell = layer === 'uniform' ? 0 : firstCell.get(layer)! + index
  const sampleX = (cell % columns) * cellSize
  const sampleY = Math.floor(cell / columns) * cellSize
  if (!ctx) {
    return { image, rect: sample ? [sampleX, sampleY, width, height] : rect }
  }
  if (sample) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(sample, sampleX, sampleY, width, height, 0, 0, width, height)
  } else {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, x, y, w, h, 0, 0, width, height)
  }
  const pixels = ctx.getImageData(0, 0, width, height)
  const middle = [86, 82, 192, 94, 81, 122, 86, 75, 133, 119, 73, 83, 86, 82, 97, 183]
  const rgba = pixels.data
  const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  const face = skin && rgb(skin)
  const color = swatch && rgb(swatch)
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < (eyes ? 56 : 88)) {
      rgba[i + 3] = 0
      continue
    }
    const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]]
    const light = (r * 3 + g * 5 + b * 2) / 10
    if (rgba[i + 3] > 164) {
      rgba[i + 3] = 255
    }
    // Quantise the brightness of a cluster together, preserving its original hue.
    // Keep white glints on the jacket trim, mute the whites of the eyes.
    const step = eyes ? 26 : hair ? 20 : 15
    const delta = Math.min(eyes ? 222 : 255, Math.round(light / step) * step) - light
    for (let c = 0; c < 3; c++) {
      rgba[i + c] += delta
    }
    const metal = r > 155 && r > g && g > b * 1.66 && g > r * (suit ? 0.73 : 0.5)
    // Fabric dye stops at job props (e.g. colour swatches and the director's book).
    const u = ((i / 4) % width) / width
    const v = Math.floor(i / 4 / width) / height
    const prop =
      suit &&
      layer !== 'lap' &&
      (layer !== 'uniform' || index < 8) &&
      layer !== 'calm' &&
      layer !== 'stride' &&
      layer !== 'reach' &&
      layer !== 'offer' &&
      ((index % 4 === 3 && u > 0.54 && v < 0.5) ||
        (index % 4 === 2 && u > 0.53 && v > 0.12 && v < 0.6))
    // Leather and warm trousers share some shadow tones with the fingers.
    // Limit skin detail below the cuff to bare legs, leaving the shoes untouched.
    const bareLeg =
      layer === 'serviceWear'
        ? index < 4
        : layer === 'ledgerWear'
          ? index >= 12
          : !layer.endsWith('Wear') &&
            layer !== 'motion' &&
            layer !== 'uniform' &&
            (index === 4 || index === 11)
    const flesh =
      !hair &&
      r > 146 &&
      r > g + (suit ? 19 : 9) &&
      g > b &&
      g < b * 1.48 &&
      g > r * 0.54 &&
      (!suit || (r - b > 36 && (v < 0.46 || bareLeg || r > 211)))
    if (suit && v > 0.83 && r > g && g > b && r - b > 30) {
      continue
    }
    const tone = suit && flesh ? face : prop ? undefined : color
    if (
      !tone ||
      light < 35 ||
      (!hair && light > 247) ||
      metal ||
      (suit && !flesh && light > 168 && r - b < 56)
    ) {
      continue
    }
    if (!hair && !suit && !flesh) {
      continue
    }
    if (
      hair &&
      ((index === 3 && b > r) || (index === 12 && r > b) || (index === 13 && light > 160))
    ) {
      continue
    }
    const level = flesh
      ? light / 210
      : Math.max(0, (light - 23) / (hair ? middle[index] - 15 : 114))
    const shine = Math.min(1, Math.max(0, level - 1)) * (hair ? 0.54 : 0.83)
    for (let c = 0; c < 3; c++) {
      const target = tone[c] * Math.min(1, level) + (255 - tone[c]) * shine
      rgba[i + c] = target * 0.94 + rgba[i + c] * 0.06
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const art: Art = { image: canvas, rect: [0, 0, width, height] }
  if (painted.size >= 112) {
    painted.delete(painted.keys().next().value!)
  }
  painted.set(key, art)
  return art
}
