import { material, uniforms } from './materials'
import { exchange, passingNeck, presentingNeck, reachNeck } from './atlas'
import { cuts } from './slices'
import type { Look } from './catalogue'

type Art = NonNullable<ReturnType<typeof material>>
type Surface = CanvasRenderingContext2D
type Step = {
  coat: number
  poseIndex: number
  body: Art
  dx: number
  top: number
  horizontal: number
  scale: number
  parts: Look
  item?: Art
  grip: number
}

// Near heel strike, far foot passing, far heel strike, near foot passing.
// The left-facing rig starts half a cycle later so the same foot leads.
export function walkingCell(stride: number, direction?: number) {
  const cells = [10, 11, 1, 0]
  return cells[(stride + (direction === -1 ? 1 : 3)) % 4]
}

// Sleeve seams measured from the neck of each coat in the contact and
// passing cells. The outer edge may be a bag, a scroll or the hem of a cape.
const shoulder = [38, 32, 0, 47, 0, 39, 36, 42, 40, 36, 41, 37, 38, 29, 35, 46]
const rearSeam = [
  'M-90 61H-53L-38 99L-56 135H-90Z',
  'M-95 58H-66L-43 103L-84 136H-95Z',
  '',
  'M-98 64H-64L-48 100L-61 138H-98Z',
  '',
  'M-93 53H-57L-39 106L-59 147H-93Z',
  'M-92 66H-55L-38 110L-70 135H-92Z',
  '',
  'M-93 63H-62L-39 109L-63 139H-93Z',
  'M-90 58H-60L-42 108L-64 146H-90Z',
  'M-93 60H-61L-41 103L-64 141H-93Z',
  '',
  'M-95 59H-63L-45 101L-67 137H-95Z',
  '',
  'M-100 62H-63L-47 106L-94 143H-100Z',
  'M-100 53H-61L-44 112L-59 146H-100Z'
]

type Carry = Omit<Step, 'horizontal'> & { item: Art; anchor: number; width: number; height: number }

// Older coats have one passing cell. For the opposite pass, plant the same
// sole, swing the free sleeve forward and bring the bent shin in front.
// Measured from the stride collar, in atlas order, before mirroring or dye.
const shins = [-21, -17, -19, -13, -18, -14, -20, -15, -14, -20, -13, -14, -19, -15, -13, -13]
const hems = [178, 152, 167, 180, 188, 163, 167, 158, 211, 168, 159, 184, 160, 172, 187, 160]
export function drawNearPass(ctx: Surface, coat: number, parts: Look) {
  const k = exchange[coat]
  const legs = material('stride', k, parts.fabric, parts.skin)!
  const swing = material('reach', k, parts.fabric, parts.skin)!
  const [x, , w, h] = cuts.stride[k]
  const [left, , width, height] = cuts.reach[k]
  const shin = shins[k]
  const hem = hems[k]
  const edge = k === 0 || k === 8 || k === 14 ? -91 : -68
  const leg = () => ctx.drawImage(legs.image, ...legs.rect, x - passingNeck[k], 0, w, h)
  ctx.save()
  ctx.clip(new Path2D(`M-41 109H50V157H130V305H${shin}V${hem}H${edge}V156L-41 138Z`))
  leg()
  ctx.restore()
  ctx.save()
  const cape = k === 3 || k === 13
  const seam = cape ? 'H-32L-46 156L-82 201H-150Z' : 'H-44L-57 68H-150Z'
  ctx.clip(new Path2D(`M-150 0H150V114${seam}`))
  ctx.drawImage(swing.image, ...swing.rect, left - reachNeck[k], 0, width, height)
  ctx.restore()
  ctx.save()
  ctx.translate(shin + 34, hem - 7)
  ctx.rotate(0.17)
  ctx.translate(-shin, -hem)
  const ankle = Math.min(hem + 32, 218)
  ctx.clip(new Path2D(`M-75 ${hem}H${shin + 2}V${ankle}L${shin - 6} 251H-75Z`))
  leg()
  ctx.restore()
}

// Keep the far palm, its cuff and the carried item together through the crossing.
export function drawCarryingStep(ctx: Surface, step: Carry) {
  const { coat, parts, poseIndex, dx, top, body, item, grip, scale, anchor } = step
  const cell = exchange[coat]
  const cross = poseIndex === 1 || poseIndex === 0
  const contact = poseIndex === 10
  const angle = contact ? 0.13 : cross ? 0.03 : 0.09
  const hand = material('offer', cell, parts.fabric, parts.skin)!
  const [x, , width, height] = cuts.offer[cell]
  const sleeve = x - presentingNeck[cell]
  ctx.save()
  ctx.translate(anchor, top)
  ctx.scale(scale, scale)
  ctx.save()
  pivot(ctx, 26, 46, angle)
  ctx.clip(new Path2D('M14 26H199V110H65L45 90H14Z'))
  ctx.drawImage(hand.image, ...hand.rect, sleeve, 0, width, height)
  ctx.restore()
  ctx.save()
  const edge = shoulder[coat]
  const seam = cross
    ? rearSeam[coat]
    : `M${edge} 24H164V${contact && coat === 11 ? 155 : 118}H${edge}Z`
  ctx.clip(new Path2D(`M-170 0H170V320H-170Z ${seam}`), 'evenodd')
  // The reading robe and blue suit have a book baked into one contact.
  // Borrow their own empty sleeve and belt, keeping the moving skirt below.
  if (contact && (coat === 6 || coat === 9)) {
    const upper = material('stride', cell, parts.fabric, parts.skin)!
    const [left, , w, h] = cuts.stride[cell]
    ctx.save()
    ctx.clip(new Path2D('M-140 0H140V123H-12L-34 159H-140Z'))
    ctx.drawImage(upper.image, ...upper.rect, left - passingNeck[cell], 0, w, h)
    ctx.restore()
    ctx.clip(new Path2D('M-161 157H-34L-12 119H160V320H-161Z'))
  }
  if (poseIndex === 0) {
    drawNearPass(ctx, coat, parts)
  } else {
    ctx.drawImage(body.image, ...body.rect, (dx - anchor) / scale, 0, step.width, step.height)
  }
  ctx.restore()
  pivot(ctx, 26, 46, angle)
  ctx.translate(sleeve + width - 34, 61)
  ctx.scale(1 / scale, 1 / scale)
  ctx.rotate(-0.16)
  const length = grip === 0 || grip === 1 ? 46 : 37
  const tall = Math.min(40, (length * item.rect[3]) / item.rect[2])
  ctx.drawImage(item.image, ...item.rect, -length / 2, -tall + 4, length, tall)
  ctx.restore()
}

// Paths are in the cropped costume's original pixels, before the material
// cache samples or dyes it. Only joints that cross another layer need a cut.
function part(ctx: Surface, art: Art, index: number, path?: string) {
  const [, , width, height] = uniforms[index].rect
  if (path) {
    ctx.save()
    ctx.clip(new Path2D(path), 'evenodd')
  }
  ctx.drawImage(art.image, ...art.rect, 0, 0, width, height)
  if (path) {
    ctx.restore()
  }
}

function pivot(ctx: Surface, x: number, y: number, angle: number) {
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.translate(-x, -y)
}

// Rotate the near thigh over the planted leg. The shin hinges independently
// at the knee, keeping the original loafer or boot attached to the ankle.
function liftKnee(ctx: Surface, art: Art, cape: boolean) {
  const x = cape ? 104 : 66
  const y = cape ? 262 : 251
  const hip = cape ? 113 : 78
  const index = cape ? 4 : 0
  const thigh = cape
    ? 'M92 173H144L133 261Q131 300 77 276L85 228L99 223Z'
    : 'M65 170H108L92 261Q90 288 39 268L49 206L64 200Z'
  const shin = cape
    ? 'M79 250Q105 234 131 250L124 303V404H57L69 307Z'
    : 'M42 240Q66 226 94 241L86 319L88 391H25L34 313Z'
  ctx.save()
  pivot(ctx, hip, 185, -0.88)
  ctx.save()
  pivot(ctx, x, y, 1.64)
  part(ctx, art, index, shin)
  ctx.restore()
  part(ctx, art, index, thigh)
  ctx.restore()
}

// On the opposite contact the near arm swings in front of the shirt,
// and the near thigh crosses in front of the weight-bearing leg.
function forwardSwing(ctx: Surface, step: Step, cape: boolean) {
  const { parts, item } = step
  const base = cape ? 4 : 0
  const standing = material('uniform', base, parts.fabric, parts.skin)
  const sleeve = material('uniform', base + 10, parts.fabric, parts.skin)
  if (!standing || !sleeve) {
    return
  }
  ctx.save()
  ctx.translate(cape ? 171 : 126, 169)
  ctx.rotate(0.45)
  ctx.translate(cape ? -110 : -76, -181)
  part(
    ctx,
    standing,
    base,
    cape
      ? 'M87 171H143L134 260L126 285L76 284L84 229L94 222Z'
      : 'M59 171H103L89 274H37L46 201L59 198Z'
  )
  ctx.restore()
  ctx.save()
  ctx.translate(cape ? 145 : 106, cape ? 95 : 67)
  ctx.rotate(item ? -1.08 : -1.59)
  ctx.translate(cape ? -116 : -100, cape ? -95 : -61)
  part(
    ctx,
    sleeve,
    base + 10,
    cape
      ? 'M58 147L125 83L144 96L106 205L43 212Z'
      : 'M0 147L83 38Q118 16 124 63Q126 83 99 109L47 208H0Z'
  )
  ctx.restore()
}

// Use the actual supporting palm from the offer cell. Compose it in local
// coordinates before the parent mirrors the whole actor, including the letter.
function carry(ctx: Surface, step: Step, cape: boolean, item: Art) {
  const { parts, grip, scale, horizontal, poseIndex } = step
  const index = cape ? 12 : 8
  const palm = material('uniform', index, parts.fabric, parts.skin)
  if (!palm) {
    return
  }
  const [sx] = uniforms[index].rect
  const { neck, rect } = uniforms[poseIndex + (cape ? 4 : 0)]
  ctx.save()
  ctx.translate(neck - rect[0] - (uniforms[index].neck - sx), 0)
  if (cape && (poseIndex === 0 || poseIndex === 11)) {
    part(ctx, palm, index, 'M162 144L198 152L245 291H188Z')
  }
  pivot(ctx, cape ? 177 : 135, 94, poseIndex === 1 ? 0.16 : poseIndex === 10 ? 0.03 : 0.1)
  part(
    ctx,
    palm,
    index,
    cape ? 'M156 82L218 98L304 80V158L201 161L155 140Z' : 'M122 85L198 92L266 75V149L124 139Z'
  )
  ctx.translate(cape ? 261 : 222, cape ? 130 : 108)
  ctx.scale(1 / horizontal, 1 / scale)
  ctx.rotate(-0.1)
  const width = grip === 0 || grip === 1 ? 46 : 37
  const height = Math.min(40, (width * item.rect[3]) / item.rect[2])
  ctx.drawImage(item.image, ...item.rect, -width / 2, -height + 4, width, height)
  ctx.restore()
}

// Remove the far sleeve only where the palm is taking its place.
const carryingMasks: Record<number, string> = {
  10: 'M0 0H222L201 82L195 141L230 175L303 190V394H0Z',
  14: 'M0 0H238L217 103V154L249 172L346 189V403H0Z',
  11: 'M0 0H167L151 93L155 218H212V391H0Z',
  15: 'M0 0H181L174 93L179 211L188 267L236 314V401H0Z'
}

export function drawUniformStep(ctx: Surface, step: Step) {
  const { coat, body, poseIndex, dx, top, horizontal, scale, item } = step
  const cape = coat === 2
  const index = poseIndex + (cape ? 4 : 0)
  ctx.save()
  ctx.translate(dx, top)
  ctx.scale(horizontal, scale)
  if (item) {
    carry(ctx, step, cape, item)
  }
  if (poseIndex === 0) {
    const front = item ? (cape ? 'H179V241L233 318' : 'H147V211H182') : cape ? 'H233' : 'H182'
    const legs = cape
      ? 'V404H127L126 305L138 251L83 238L76 286H0Z'
      : 'V391H94L90 369L87 319L98 238L55 216L48 201H0Z'
    part(ctx, body, index, `M0 0${front}${legs}`)
    liftKnee(ctx, body, cape)
  } else if (poseIndex === 1) {
    if (cape) {
      const [x, y, w, h] = body.rect
      ctx.save()
      ctx.clip(new Path2D('M62 205L76 136L149 88L157 117L125 219H69Z'))
      ctx.drawImage(body.image, x + w * 0.16, y + h * 0.54, w * 0.16, h * 0.05, 60, 85, 100, 135)
      ctx.restore()
    }
    part(
      ctx,
      body,
      index,
      cape
        ? 'M0 0H244L232 94L230 160L325 225V404H0Z M65 205L78 139L146 93L154 117L123 216H71Z'
        : 'M106 0H194L184 112L200 180L273 198V392H0V196H83L92 169L109 124L83 86Z'
    )
    forwardSwing(ctx, step, cape)
  } else {
    part(ctx, body, index, item ? carryingMasks[index] : undefined)
  }
  ctx.restore()
}
