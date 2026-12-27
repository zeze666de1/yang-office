import { partFor } from './catalogue'
import { chosenEyes, features, nativeFrames } from './cast-features'
import { headFor } from './face-geometry'
import { eyewear } from './head-surface'
import type { Art } from './hair-art'
import type { Figure, Pose } from './rig'
import type { TeamFrame } from './team-cuts'

type Surface = CanvasRenderingContext2D
export type CastMove = 'step' | 'stride' | 'read' | 'inspect' | TeamFrame

// Both side views have a single visible eye. Keep the earring in front of
// the braid, and the two charts in the satchel in front of the hair tips.
const profile =
  'M0 175H188L204 168L202 155Q188 144 195 130L202 124L224 118Q253 105 262 70' +
  'Q284 72 286 103L310 105V175H418V418H0Z'
const walking = {
  size: 418,
  cx: 220,
  cy: 122,
  unit: 1.97,
  keep: profile,
  hair: 'M65 0H318V104H286V174H65Z',
  face: 'M192 117H306V165L249 170V181L222 174H192ZM245 64H290V127H245Z'
}
const ankles = 'M147 378L180 386L172 403H146ZM220 382H248L265 399H225Z'
export const moves = {
  step: {
    ...walking,
    hands:
      'M206 274L231 271L240 299L214 306L205 297ZM256 267L270 259L290 279L274 300L262 294Z' +
      'M194 376H219L230 392L210 393ZM225 342L250 354L247 365L228 357Z'
  },
  stride: {
    ...walking,
    hands:
      'M274 220L292 203L306 208L313 232L286 247L275 240Z' +
      'M104 355L116 347L138 367L130 390L115 385ZM277 375L300 359L322 375L302 385Z'
  },
  read: {
    size: 420,
    cx: 226,
    cy: 131,
    unit: 1.98,
    keep:
      'M0 175H157L157 156Q144 139 156 130L180 121Q211 112 224 72Q253 62 268 101' +
      'L270 128L263 151L246 161L275 155L292 145H420V420H0Z',
    hair: 'M70 0H320V146L261 154L242 163L190 169H70Z',
    face: 'M145 64H274V153L236 168L223 181L150 170Z',
    hands: `M208 217L223 207L247 219L240 246L209 244ZM282 222L303 202L314 219L301 248L282 243Z${ankles}`
  },
  inspect: {
    size: 420,
    cx: 217,
    cy: 130,
    unit: 1.97,
    keep:
      'M0 171L152 170L153 154Q143 147 148 131L174 117Q201 107 211 67Q247 63 259 99' +
      'L260 102Q279 107 282 135L278 142L333 128H420V420H0Z',
    hair: 'M60 0H322V127L282 136Q276 96 244 101Q213 106 218 146L206 169H60Z',
    face: 'M145 60H265V103Q220 98 220 139L208 171L150 171Z',
    hands: `M195 199L215 170L238 181L217 210L203 219ZM288 212L309 194L317 208L306 236L286 237Z${ankles}`
  }
}

export function motionMask(ctx: Surface, move: CastMove, mark: (p: Path2D, c: string) => void) {
  const cut = typeof move === 'string' ? moves[move] : move
  ctx.save()
  ctx.scale(142 / cut.size, 142 / cut.size)
  if ('hair' in cut) {
    mark(new Path2D(cut.hair), '#f00')
  } else {
    const outside = new Path2D(cut.keep)
    outside.rect(0, 0, cut.size, cut.size)
    ctx.save()
    ctx.clip(outside, 'evenodd')
    mark(outside, '#f00')
    ctx.restore()
  }
  ctx.save()
  ctx.clip(new Path2D(cut.keep))
  mark(new Path2D(cut.face), '#0f0')
  ctx.restore()
  mark(new Path2D(cut.hands), '#00f')
  ctx.restore()
}

// Local centres and radii in the original sheets. The inspection frame
// deliberately keeps the near eye shut and the lens over the far one.
type Lens = { x: number; y: number; rx: number; ry: number }
const half = ({ x, y, rx, ry }: Lens) => ({ x: x / 2, y: y / 2, rx: rx / 2, ry: ry / 2 })
const side = {
  near: { x: 264, y: 121, rx: 15, ry: 19 },
  far: { x: 295, y: 120, rx: 7, ry: 15 },
  ear: { x: 210, y: 125 }
}
const read = {
  near: { x: 208, y: 133, rx: 20, ry: 19 },
  far: { x: 253, y: 125, rx: 13, ry: 18 },
  ear: { x: 176, y: 132 }
}
const inspect = {
  near: { x: 198, y: 134, rx: 21, ry: 20 },
  far: { x: 248, y: 132, rx: 15, ry: 19 },
  ear: { x: 165, y: 133 }
}

function replaceEye(ctx: Surface, figure: Figure, pose: Pose, eye: Lens, far: boolean) {
  const { x, y, rx, ry } = eye
  const [nx, ny, fx, fy] = features[figure.avatar]
  ctx.save()
  ctx.beginPath()
  if (nativeFrames(figure.avatar) === 'round') {
    ctx.ellipse(x, y, rx - 3, ry - 3, 0, 0, Math.PI * 2)
    ctx.roundRect(x - rx + 4, y - ry - 16, rx * 2 - 8, 13, 4)
  } else {
    ctx.roundRect(x - rx, y - ry - 16, rx * 2, ry * 2 + 16, 8)
  }
  ctx.clip()
  ctx.fillStyle = partFor('skin', figure.parts?.skin)?.swatch ?? '#ffcca4'
  ctx.fillRect(x - rx, y - ry - 16, rx * 2, ry * 2 + 16)
  ctx.translate(x, y)
  ctx.scale(rx / (far ? 7 : 9), ry / 9)
  ctx.translate(far ? -fx : -nx, far ? -fy : -ny)
  chosenEyes(ctx, figure, pose, figure.avatar)
  ctx.restore()
}

export function motionFeatures(
  ctx: Surface,
  figure: Figure,
  pose: Pose,
  move: CastMove,
  eyes: boolean,
  frames?: Art,
  originalHair?: Art
) {
  const team = typeof move !== 'string'
  const cut = team ? move : moves[move]
  const lens = team ? move : move === 'inspect' ? inspect : move === 'read' ? read : side
  const { near, far, ear } = lens
  const choice = figure.parts?.glasses
  const change = frames || (choice && choice !== 'original')
  const ledger = figure.avatar === 8
  const ledgerSide = team && move.profile && ledger
  ctx.save()
  ctx.scale(142 / cut.size, 142 / cut.size)
  // The temple crosses the original sideburn before entering the face.
  // With replacement hair this part of the native cell is already masked.
  if (ledgerSide && change && originalHair) {
    const [x, y] = originalHair.rect
    ctx.drawImage(originalHair.image, x + 211, y + 87, 18, 5, 211, 92, 18, 7)
  }
  ctx.clip(new Path2D(cut.keep))
  if (team && move.flipped) {
    ctx.translate(cut.size, 0)
    ctx.scale(-1, 1)
  }
  if (lens === inspect) {
    ctx.clip(new Path2D('M140 70H225V112L219 122V158H140Z'))
  }
  if (eyes) {
    replaceEye(ctx, figure, lens === inspect ? { ...pose, blink: true } : pose, near, false)
    if (lens === read || (team && !move.profile)) {
      replaceEye(ctx, figure, pose, far, true)
    }
  }
  if (change && (!team || nativeFrames(figure.avatar) === 'round')) {
    const profile = lens === side || (team && move.profile)
    ctx.beginPath()
    ctx.moveTo(ledgerSide ? 228 : ear.x, ledgerSide ? 95 : team && !ledger ? near.y + 4 : ear.y)
    ctx.lineTo(near.x - near.rx, near.y)
    ctx.moveTo(near.x + near.rx, ledger ? near.y : near.y - 2)
    ctx.quadraticCurveTo(
      near.x + near.rx + 4,
      ledger ? (near.y + far.y) / 2 - 1 : near.y - 8,
      far.x - far.rx,
      far.y
    )
    for (const rim of lens === read || (team && !profile) ? [near, far] : [near]) {
      ctx.moveTo(rim.x + rim.rx, rim.y)
      ctx.ellipse(rim.x, rim.y, rim.rx, rim.ry, 0, 0, Math.PI * 2)
    }
    ctx.strokeStyle = partFor('skin', figure.parts?.skin)?.swatch ?? '#ffc69d'
    ctx.lineWidth = ledger ? 8 : 6.6
    ctx.stroke()
    if (lens === side) {
      ctx.clearRect(290, 100, 18, 38)
      ctx.strokeStyle = '#31202a'
      ctx.lineWidth = 3
      ctx.stroke(new Path2D('M285 103Q284 114 290 122L289 137'))
    } else if (ledgerSide) {
      // The far lens protrudes beyond the nose. Leave the cheek continuous
      // at both ends of the arc, including the darker skin selections.
      ctx.clearRect(291, 75, 20, 37)
      ctx.fillStyle = ctx.strokeStyle
      ctx.beginPath()
      ctx.moveTo(285, 77)
      ctx.lineTo(291, 75)
      ctx.quadraticCurveTo(288, 96, 299, 111)
      ctx.lineTo(291, 117)
      ctx.lineTo(285, 112)
      ctx.fill()
      ctx.strokeStyle = '#31202a'
      ctx.lineWidth = 3
      ctx.stroke(new Path2D('M291 74Q288 96 299 111L297 116'))
    } else if (profile) {
      // The reader's far rim projects beyond the face. Stop at the nose
      // rather than erasing the cheek or the book in front of the sleeve.
      ctx.clearRect(294, 85, 17, 29)
      ctx.strokeStyle = '#31202a'
      ctx.lineWidth = 3
      ctx.stroke(new Path2D('M294 85Q292 100 296 111L301 116'))
    }
  }
  if (change) {
    if (frames) {
      ctx.drawImage(frames.image, ...frames.rect, ear.x, near.y - 28, far.x + far.rx - ear.x, 50)
    } else if (choice !== 'none') {
      const p = headFor(figure)
      ctx.scale(2, 2)
      eyewear(
        ctx,
        {
          ...p,
          ear: { x: ear.x / 2, y: ear.y / 2 },
          center: (near.x + far.x) / 4,
          near: { ...p.near, frame: half(near) },
          far: { ...p.far, frame: half(far) }
        },
        choice === 'square'
      )
    }
  }
  ctx.restore()
}
