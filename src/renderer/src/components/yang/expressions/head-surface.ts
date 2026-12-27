import { partFor } from './catalogue'
import type { HeadPlan, Expression, EyePlan } from './head-plan'

type Surface = CanvasRenderingContext2D
function skinTone(skin?: string) {
  return partFor('skin', skin)?.swatch ?? '#ffdcc2'
}
function ink(ctx: Surface, color: string, width: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
}
function paint(ctx: Surface, color: string) {
  ctx.fillStyle = color
  ctx.fill()
}
function oval(ctx: Surface, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  paint(ctx, color)
}

export function skull(ctx: Surface, p: HeadPlan, skin?: string) {
  const { crown, chin, rx, cheek, ear, jaw } = p
  const end = p.center - 1 + jaw / 2
  const start = end - jaw
  const round = p.type === 'sweet' || p.type === 'warm' || p.type === 'sunny' || p.type === 'mild'
  const slim = p.type === 'elegant' || p.type === 'keen'
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(-rx - 1, crown * 0.49)
  ctx.bezierCurveTo(-rx - 1, crown + 10, -rx * 0.62, crown, -3, crown)
  ctx.bezierCurveTo(17, crown, cheek - 0.4, crown + 9, cheek - 1.4, p.eyeY - 6)
  ctx.quadraticCurveTo(cheek - 1.8, p.eyeY - 2, cheek - 0.5, p.eyeY + 2)
  ctx.bezierCurveTo(
    cheek + 1,
    p.nose.y - 1,
    cheek,
    p.nose.y + 2.2,
    cheek - (round ? 1.8 : 3.3),
    p.nose.y + 5.1
  )
  if (round) {
    ctx.bezierCurveTo(28.5, chin - 4, 24, chin - 0.6, end, chin)
    ctx.quadraticCurveTo((end + start) / 2, chin + 0.75, start, chin - 0.2)
    ctx.quadraticCurveTo(-8, chin - 0.85, ear.x - 3.4, ear.y + 6.5)
  } else {
    ctx.quadraticCurveTo(24, chin - 4.3, end, chin - 0.45)
    ctx.quadraticCurveTo((end + start) / 2, chin + 0.6, start, chin - 0.3)
    ctx.lineTo(slim ? -7.7 : -10.8, slim ? chin - 4.7 : chin - 6.6)
    ctx.quadraticCurveTo(-14, chin - 9, ear.x - 3.4, ear.y + 6.5)
  }
  ctx.bezierCurveTo(-rx + 1.3, ear.y + 0.5, -rx - 1, -24, -rx - 1, crown * 0.49)
  ctx.closePath()
  paint(ctx, skinTone(skin))
  ink(ctx, '#482737', 2.05)
  ctx.clip()
  ctx.beginPath()
  ctx.moveTo(-42, crown - 4)
  ctx.lineTo(11, crown - 4)
  ctx.bezierCurveTo(-16, crown - 1, -26, -33, ear.x + 4, ear.y - 0.5)
  ctx.bezierCurveTo(-9, chin - 6, -2, chin - 0.6, 21, chin - 2.6)
  ctx.lineTo(23, chin + 6)
  ctx.lineTo(-42, chin + 6)
  ctx.closePath()
  paint(ctx, 'rgba(143,56,50,.19)')
  ctx.beginPath()
  ctx.moveTo(-40, -48)
  ctx.bezierCurveTo(-32, -55, -34, -16, -12, -9)
  ctx.lineTo(-7, 3)
  ctx.lineTo(-40, 2)
  paint(ctx, 'rgba(134,55,50,.17)')
  oval(ctx, 7, crown + 12, 10, 4.4, 'rgba(255,242,218,.13)')
  ctx.restore()
}

export function nearEar(ctx: Surface, p: HeadPlan, skin?: string) {
  ctx.save()
  ctx.translate(p.ear.x, p.ear.y)
  ctx.beginPath()
  ctx.moveTo(2, 4.55)
  ctx.bezierCurveTo(-3.8, 5.8, -9, -1.6, -5.5, -5.3)
  ctx.bezierCurveTo(-2.8, -7.4, 0.9, -5.5, 2.2, -2.8)
  paint(ctx, skinTone(skin))
  ink(ctx, '#703b3c', 1.5)
  ctx.beginPath()
  ctx.moveTo(-4, -1.8)
  ctx.quadraticCurveTo(-2.6, -4.2, 0, -1.6)
  ctx.lineTo(-1.8, 0.5)
  ink(ctx, '#aa5647b8', 1.4)
  ctx.restore()
}

function eye(ctx: Surface, p: HeadPlan, eyePlan: EyePlan, mood: Expression) {
  const { x, y, radius: r, scale, far, lid, pupil, brow } = eyePlan
  const happy = mood.mood === 'happy'
  const work = mood.mood === 'work'
  const curious = mood.mood === 'puzzled'
  const h = lid * (work ? 0.78 : happy ? 0.84 : curious ? 1.06 : 1)
  const rise = (p.tilt + (work ? 0.5 : 0)) * (far ? -0.45 : 0.7)
  const by = brow.y + (work ? 0.35 : curious && !far ? -1.6 : happy ? -0.75 : 0)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(brow.x - r * 0.85, by - rise * 0.32)
  ctx.quadraticCurveTo(brow.x - r * 0.06, by - p.arch, brow.x + r * 0.83, by + rise * 0.38)
  ink(ctx, '#4c2b36', p.brow * (far ? 0.88 : 1))
  if (mood.blink) {
    ctx.beginPath()
    ctx.moveTo(x - r * 0.88, y + 0.55)
    ctx.quadraticCurveTo(x, y + (happy ? -3 : 3.2), x + r * 0.88, y + 0.2)
    ink(ctx, '#4d2935', 1.85)
    ctx.restore()
    return
  }
  const corner = y - 0.08 * h + (p.type === 'sweet' && !far ? 0.9 : 0)
  const upper = () => {
    ctx.moveTo(x - r, corner - rise)
    ctx.bezierCurveTo(
      x - r * 0.55,
      y - h * (p.type === 'sweet' && !far ? 0.57 : 0.66) - rise * 0.25,
      x + r * 0.54,
      y - h * 0.68 + rise * 0.18,
      x + r,
      y - h * 0.2 + rise * 0.23
    )
  }
  ctx.beginPath()
  upper()
  ctx.bezierCurveTo(x + r * 0.87, y + h * 0.68, x - r * 0.69, y + h * 0.71, x - r, corner - rise)
  ctx.closePath()
  paint(ctx, '#fff6e8')
  ctx.save()
  ctx.clip()
  const px = pupil.x
  const py = pupil.y + (work ? 0.9 : 0)
  const iris = 4.01 * scale
  oval(ctx, px, py, iris, h * 0.62, p.iris)
  oval(ctx, px, py + h * 0.28, iris * 0.85, h * 0.25, p.light)
  oval(ctx, px, py - h * 0.08, iris * 0.69, h * 0.39, '#321c2c')
  oval(ctx, px - iris * 0.4, py - h * 0.18, 1.14 * scale, 1.14, '#fff9e7')
  ctx.restore()
  ctx.beginPath()
  upper()
  ink(ctx, '#402235', p.brow < 2 ? 2.25 : 1.98)
  if (p.brow < 2) {
    ctx.beginPath()
    ctx.moveTo(x + (far ? 1 : -1) * r * 0.75, y - h * 0.23)
    ctx.lineTo(x + (far ? 1 : -1) * r * 1.1, corner - 1.1)
    ink(ctx, '#402235', 1.55)
  }
  ctx.restore()
}

export function expression(ctx: Surface, p: HeadPlan, mood: Expression) {
  const happy = mood.mood === 'happy'
  const { near, far, nose, mouth } = p
  ctx.save()
  ctx.globalAlpha = p.blush + (happy ? 0.12 : 0)
  for (const e of [near, far]) {
    const x = e.x + (e.far ? 3 : -4),
      y = e.y + 8.6
    const radius = e.far ? 3.4 : 6.4
    const blush = ctx.createRadialGradient(x, y, 0, x, y, radius)
    blush.addColorStop(0, '#da604e')
    blush.addColorStop(1, '#ed786000')
    ctx.fillStyle = blush
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  ctx.restore()
  eye(ctx, p, near, mood)
  eye(ctx, p, far, mood)
  ctx.beginPath()
  ctx.moveTo(nose.x, nose.y - 1.16)
  ctx.lineTo(nose.x + 0.87, nose.y - 0.1)
  ink(ctx, '#ac5548cd', 1.22)
  const { x, y } = mouth
  if (mood.mood === 'speak' && mood.speak) {
    oval(ctx, x, y, 3.95, 2.65, '#8a3842')
    oval(ctx, x, y + 1, 2.8, 1.02, '#f1907b')
  } else if (mood.mood === 'puzzled') {
    oval(ctx, x, y, 1.86, 1.48, '#974746')
  } else {
    const w = happy ? 5.9 : p.type === 'sweet' ? 4.95 : p.type === 'keen' ? 6.15 : 5.05
    const curve = mood.mood === 'work' ? 0.3 : p.smile + (happy ? 1.75 : 0)
    ctx.beginPath()
    ctx.moveTo(x - w, y - (p.type === 'keen' ? 1.5 : 0.5))
    ctx.quadraticCurveTo(x, y + curve, x + w, y - (p.type === 'keen' ? 0.1 : 0.9))
    ink(ctx, '#914439', 1.36)
  }
}

export function eyewear(ctx: Surface, p: HeadPlan, square: boolean) {
  const a = p.near.frame,
    b = p.far.frame
  const color = square ? '#572d32' : '#90502f'
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(p.ear.x + 1.6, p.ear.y - 4)
  ctx.lineTo(a.x - a.rx, a.y - 1.5)
  ctx.moveTo(a.x + a.rx, a.y - 0.65)
  ctx.quadraticCurveTo(p.center + 1, a.y - 3, b.x - b.rx, b.y - 0.55)
  ink(ctx, color, 1.7)
  for (const { x, y, rx, ry } of [a, b]) {
    ctx.beginPath()
    if (square) {
      ctx.roundRect(x - rx, y - ry, 2 * rx, 2 * ry, Math.min(ry * 0.53, rx * 0.56))
    } else {
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    }
    ink(ctx, color, square ? 1.9 : 1.65)
  }
  ctx.restore()
}
