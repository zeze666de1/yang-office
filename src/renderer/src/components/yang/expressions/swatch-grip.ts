import { holds } from './atlas'
import { tint } from './cast-layers'
import { partFor, type LookSlot } from './catalogue'
import type { Art } from './hair-art'
import { actionArt, portraitArt, type PortraitMood } from './index'
import { material, portraitSheet } from './materials'
import type { Figure, Pose } from './rig'

type Surface = CanvasRenderingContext2D
type Grip = {
  // Erase in the original standing or dialogue cell. The replacement sleeve,
  // fingertips and swatch pivot are measured in the donor cell instead.
  clear: string
  transform: [number, number, number, number]
  sleeve: string
  hand: string
  pivot: [number, number, number, number]
}

// Engineering. The compass and chip form one silhouette on cast.png.
// Borrow the same engineer's rolled cuff from the third workshop cell.
const mechanic: Grip = {
  clear: 'M235 162L244 145L252 121L268 113L282 113V76H364V248H268L248 230L243 190Z',
  transform: [-3, 0, 1, 1],
  sleeve:
    'M229 164L247 175L259 178L277 170L282 154L299 152L300 144L307 140L313 138' +
    'Q320 132 329 142L336 157L328 191L322 245H266L246 228L242 197Z',
  hand: 'M94 64L97 53L99 52L100 48L111 46L116 54L104 70H97Z',
  pivot: [305, 153, 100, 0.26]
}

// The dialogue sheet has a different sleeve in each column. The other
// hand stays on the original pack strap in both cases.
const engineerBadge: Grip = {
  clear: 'M277 246L286 230L291 211H368V368H289L284 337L271 325L278 279Z',
  transform: [-4, 4, 0.94, 1],
  sleeve:
    'M283 249L300 264L304 238L309 226L324 222L326 210L337 207L345 201L351 202' +
    'Q355 194 366 209L375 223L363 271L367 358H312L285 334Z',
  hand: 'M106 107L107 81L116 73L127 69L133 79L121 94L122 109Z',
  pivot: [336, 222, 87, -0.04]
}

// Finance. This is the wearer's matching 406px portrait, including the
// buttoned waistcoat that is hidden behind the ledger on the standing sheet.
// Follow the thumb across the coin instead of bringing its bottom rim along.
const ledgerArm =
  'L243 222L265 219L291 235L299 227L299 203Q303 184 325 183L312 179' +
  'Q303 171 315 166L334 166Q354 177 362 205L358 247L380 300L356 378H296'
const accountant: Grip = {
  clear: 'M215 263L224 219L237 158L246 142L288 136H352V280H260L255 269L232 267Z',
  transform: [44, 1, 0.73, 0.7],
  // Overlap the pointed hem below the book, leaving the trouser seam intact.
  sleeve: `M235 222${ledgerArm}L294 389L251 384L226 376Z`,
  hand: 'M101 67L108 64L108 58L119 57L128 67L121 90H105Z',
  pivot: [317, 181, 114, 0.56]
}

function ledgerBadge(speaking: boolean): Grip {
  // Keep the left hand in front of the new vest. In the next column this
  // same hand is touching the glasses and the edge of the book starts lower.
  const edge = speaking
    ? 'M110 368L124 311L134 270L146 258L205 259L227 269'
    : 'M108 364L109 354Q144 358 145 334L148 314L138 304L117 302L128 265L141 254L206 260L219 269'
  return {
    ...accountant,
    clear: `${edge}L236 240L249 219L286 204H368V368Z`,
    transform: [speaking ? 14 : 8, 4, 0.88, 0.95],
    // Take the knot and both sides of the V from one cell. A splice through
    // the middle of the tie exposes a second white collar below the first.
    sleeve: `M138 251L151 225L167 220L202 225L219 220L238 219${ledgerArm}${speaking ? 'H107L135 270Z' : 'H111L111 368Q163 365 156 323L120 312Z'}`,
    pivot: [317, 181, 90, 0.38]
  }
}

const cache = new WeakMap<CanvasImageSource, Map<string, Art>>()

// Match the existing wrist tint, never the colour of the selected hairstyle.
// One isolated cell per original pose and skin. No edits to the shared sheet.
function sleeveArt(source: Art, grip: Grip, figure: Figure): Art | undefined {
  const skin = figure.parts?.skin
  if (!partFor('skin', skin)?.swatch) {
    return source
  }
  const key = [source.rect.join(','), skin].join('|')
  let cells = cache.get(source.image)
  if (!cells) {
    cells = new Map()
    cache.set(source.image, cells)
  }
  const prior = cells.get(key)
  if (prior) {
    return prior
  }
  const n = source.rect[2]
  const image = document.createElement('canvas')
  image.width = image.height = n
  const ctx = image.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return
  }
  ctx.drawImage(source.image, ...source.rect, 0, 0, n, n)
  ctx.scale(n / 142, n / 142)
  tint(ctx, { ...figure, parts: { skin } }, figure.avatar, grip.hand, new Path2D())
  const art: Art = { image, rect: [0, 0, n, n] }
  cells.set(key, art)
  return art
}

function replace(ctx: Surface, grip: Grip, sleeve: Art, fan: Art, pose: Pose) {
  const n = pose.close ? 368 : 418
  const unit = ctx.canvas.width / n
  const [dx, dy, sx, sy] = grip.transform
  const [x, y, width, angle] = grip.pivot
  const height = (width * fan.rect[3]) / fan.rect[2]
  ctx.save()
  // Original dialogue portraits always face the viewer.
  if (!pose.close && pose.direction === -1) {
    ctx.translate(ctx.canvas.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.scale(unit, unit)
  ctx.save()
  ctx.clip(new Path2D(grip.clear))
  ctx.clearRect(0, 0, n, n)
  ctx.restore()
  ctx.translate(dx, dy)
  ctx.scale(sx, sy)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.drawImage(fan.image, ...fan.rect, -width * 0.4, -height * 0.84, width, height)
  ctx.restore()
  ctx.clip(new Path2D(grip.sleeve))
  ctx.drawImage(sleeve.image, ...sleeve.rect, 0, 0, sleeve.rect[2], sleeve.rect[3])
  ctx.restore()
}

export function swatchGrip(
  figure: Figure,
  pose: Pose,
  mood: PortraitMood,
  custom: (slot: LookSlot) => Art | undefined
) {
  const { avatar, parts } = figure
  if (
    parts?.prop !== 'design' ||
    (avatar !== 7 && avatar !== 8) ||
    figure.maintenance ||
    (figure.role !== undefined && figure.role !== avatar) ||
    pose.visit ||
    pose.exchange ||
    pose.seated ||
    pose.carrying ||
    (pose.close
      ? !['listen', 'idle', 'speak'].includes(pose.motion) ||
        (mood !== 'listen' && mood !== 'speak')
      : pose.motion !== 'idle') ||
    (parts.coat && parts.coat !== 'original') ||
    (parts.fabric && parts.fabric !== 'original') ||
    custom('prop') ||
    custom('coat')
  ) {
    return
  }
  const engineering = avatar === 7
  const native =
    engineering && !pose.close
      ? actionArt('eng', 2)
      : portraitArt(engineering ? 'eng' : 'fin', 'happy')
  const image = portraitSheet(native)
  const fan = material('props', 10 + holds.indexOf('design'))
  if (!image || !fan) {
    return
  }
  const grip = engineering
    ? pose.close
      ? engineerBadge
      : mechanic
    : pose.close
      ? ledgerBadge(mood === 'speak')
      : accountant
  const sleeve = sleeveArt({ image, rect: native.rect }, grip, figure)
  if (!sleeve) {
    return
  }
  return {
    base: { ...figure, parts: { ...parts, prop: 'original' } },
    paint: (ctx: Surface) => replace(ctx, grip, sleeve, fan, pose)
  }
}
