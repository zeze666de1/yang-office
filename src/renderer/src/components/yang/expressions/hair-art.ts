import type { Rect } from './slices'
import { partFor } from './catalogue'

export type Art = { image: CanvasImageSource; rect: Rect }

const hairCrops: Rect[] = [
  [43, 44, 262, 256],
  [335, 42, 263, 257],
  [635, 62, 271, 243],
  [945, 49, 278, 251],
  [41, 343, 257, 241],
  [326, 341, 293, 275],
  [649, 358, 258, 261],
  [944, 343, 285, 259],
  [35, 645, 274, 235],
  [335, 650, 276, 242],
  [637, 651, 266, 228],
  [934, 632, 296, 289],
  [36, 934, 260, 260],
  [330, 934, 281, 252],
  [625, 946, 284, 244],
  [943, 940, 282, 245]
]

export function hairArt(
  image: HTMLImageElement | undefined,
  index: number,
  dye: string | undefined,
  painted: Map<string, Art>
): Art | undefined {
  const reference = index === 10 || index === 11
  const rect: Rect =
    index === 10 ? [942, 96, 771, 668] : index === 11 ? [74, 50, 792, 780] : hairCrops[index]
  if (
    !image ||
    !rect ||
    image.naturalWidth !== (reference ? 1774 : 1254) ||
    image.naturalHeight !== (reference ? 887 : 1254)
  ) {
    return
  }
  const natural = [
    'walnut',
    'ocean',
    'silver',
    'walnut',
    'walnut',
    'amber',
    'walnut',
    'ink',
    'amber',
    'walnut',
    'ink',
    'amber',
    'ink',
    'ink',
    'walnut',
    'amber'
  ]
  const swatch = dye && partFor('dye', dye)?.swatch
  if (!swatch || natural[index] === dye) {
    return { image, rect }
  }
  const key = `hair.${index}.${swatch}`
  const prior = painted.get(key)
  if (prior) {
    return prior
  }
  const canvas = document.createElement('canvas')
  const [x, y, w, h] = rect
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return { image, rect }
  }
  ctx.drawImage(image, x, y, w, h, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const rgba = pixels.data
  const colour = [1, 3, 5].map((i) => Number.parseInt(swatch.slice(i, i + 2), 16))
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]]
    if (
      !rgba[i + 3] ||
      (index === 13 && r > 163) ||
      (index === 12 && r > b) ||
      (index === 3 && b > r) ||
      (index === 9 && g > r) ||
      (r > 176 && g > b * 1.75) ||
      (index === 11 && b > 146 && g > b * 1.1 && r - g < 54)
    ) {
      continue
    }
    const luminance = (r * 0.3 + g * 0.56 + b * 0.14) / 255
    const light = Math.max(0, (luminance - 0.56) / 0.44)
    for (let c = 0; c < 3; c++) {
      const shade = colour[c] * Math.min(luminance / 0.56, 1) + (255 - colour[c]) * light
      rgba[i + c] = rgba[i + c] * 0.16 + shade * 0.84
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const art: Art = { image: canvas, rect: [0, 0, w, h] }
  if (painted.size >= 112) {
    painted.delete(painted.keys().next().value!)
  }
  painted.set(key, art)
  return art
}
