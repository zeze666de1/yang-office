import { partFor, type LookSlot } from './catalogue'
import { defaultFaceLookFor } from './face-styles'
import { fitHair, hairFor, headFor } from './face-geometry'
import type { HeadPlan } from './head-plan'
import { skull, nearEar, expression, eyewear } from './head-surface'
import { hairLayer, material } from './materials'
import type { Figure, Pose } from './rig'

type Surface = CanvasRenderingContext2D
type Art = NonNullable<ReturnType<typeof material>>

// The front lock follows the brow line. Keep the path fixed during a blink,
// a raised eyebrow or a change of glasses so the hair never moves with them.
function hairOpening(ctx: Surface, p: HeadPlan, hair: number) {
  const near = p.near.brow,
    far = p.far.brow
  const side = p.near.frame.x - p.near.frame.rx - 0.5
  const line = near.y - 4.1
  const fringe = hair === 10 || hair === 7 || hair === 15
  ctx.beginPath()
  ctx.rect(-118, -144, 240, 220)
  ctx.moveTo(side, p.eyeY + 5)
  ctx.quadraticCurveTo(side - 1, p.eyeY - 4, near.x - 7.25, p.eyeY - 9.5)
  ctx.bezierCurveTo(near.x - 4.9, near.y - 0.7, near.x + 1.2, line - 0.6, near.x + 5.8, line + 0.3)
  if (fringe) {
    ctx.quadraticCurveTo(p.center + 0.3, line + 3, p.center + 0.4, near.y + 2.7)
    ctx.quadraticCurveTo(p.center + 2.9, line + 3, far.x - 3.2, far.y - 3.5)
  }
  ctx.quadraticCurveTo(far.x, far.y - 6.5, far.x + 6.8, far.y - 3.2)
  ctx.lineTo(p.cheek - 0.4, p.eyeY - 2.5)
  ctx.lineTo(p.cheek + 0.6, p.nose.y + 3.5)
  ctx.lineTo(p.center + 6, p.chin + 1.2)
  ctx.lineTo(p.center - 6, p.chin + 1.2)
  ctx.quadraticCurveTo(side + 1.6, p.ear.y + 6, side, p.eyeY + 5)
  ctx.closePath()
  ctx.clip('evenodd')
}

// Close the transparent gaps behind the cropped sideburns. This layer
// stays behind the skull, so no dark patch can land on a cheek.
function nape(ctx: Surface, p: HeadPlan, hair: number, dye: string) {
  if (hair !== 10 && hair !== 11) {
    return
  }
  const rect = fitHair(p, hair)
  ctx.save()
  ctx.translate(rect.x, rect.y)
  ctx.scale(rect.w, rect.h)
  ctx.beginPath()
  if (hair === 10) {
    ctx.moveTo(0.06, 0.48)
    ctx.lineTo(0.23, 0.21)
    ctx.lineTo(0.365, 0.036)
    ctx.lineTo(0.545, 0.036)
    ctx.lineTo(0.81, 0.34)
    ctx.lineTo(0.73, 0.57)
    ctx.lineTo(0.39, 0.84)
    ctx.lineTo(0.31, 0.93)
    ctx.lineTo(0.28, 0.9)
    ctx.lineTo(0.23, 0.94)
    ctx.lineTo(0.16, 0.83)
  } else {
    ctx.moveTo(0.25, 0.45)
    ctx.lineTo(0.55, 0.28)
    ctx.lineTo(0.7, 0.38)
    ctx.lineTo(0.58, 0.74)
    ctx.lineTo(0.35, 0.81)
  }
  ctx.closePath()
  ctx.fillStyle = partFor('dye', dye)?.swatch ?? '#433345'
  ctx.fill()
  ctx.fillStyle = hair === 10 ? '#1d10366b' : '#4e231e80'
  ctx.fill()
  ctx.restore()
}

export function portrait(
  ctx: Surface,
  figure: Figure,
  pose: Pose,
  base: number,
  custom: (slot: LookSlot) => Art | undefined
) {
  const { parts = {} } = figure
  const p = headFor(figure)
  const defaults = defaultFaceLookFor(base, figure.manner)
  const hair = hairFor(figure)
  const dye = parts.dye && parts.dye !== 'original' ? parts.dye : defaults.dye
  const specs = parts.glasses && parts.glasses !== 'original' ? parts.glasses : defaults.glasses
  const ownHair = custom('hair')
  const ownGlasses = custom('glasses')
  const wig = ownHair ?? hairLayer(hair, dye)
  const rect = fitHair(p, ownHair ? 0 : hair)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (pose.close) {
    ctx.translate(0, p.eyeY + 4)
    ctx.rotate(p.angle)
    ctx.translate(0, -p.eyeY - 4)
  }
  if (wig && !ownHair) {
    nape(ctx, p, hair, dye)
  }
  skull(ctx, p, parts.skin)
  expression(ctx, p, pose)
  const reverse = !ownHair && (wig ? hair === 10 : pose.direction === -1)
  const art = wig ?? material(reverse ? 'reverse' : 'caps', hair, dye)
  if (art) {
    ctx.save()
    hairOpening(ctx, p, ownHair ? 0 : hair)
    if (reverse) {
      ctx.scale(-1, 1)
    }
    ctx.drawImage(
      art.image,
      ...art.rect,
      reverse ? -rect.x - rect.w : rect.x,
      rect.y,
      rect.w,
      rect.h
    )
    ctx.restore()
  }
  if (wig && !ownHair && (hair === 11 || hair === 10)) {
    // The ear sits over the temple. Let a short lock cover the back of
    // the jaw where the hollow in the hair sheet extends past the ear.
    ctx.save()
    ctx.translate(p.ear.x, p.ear.y)
    ctx.beginPath()
    ctx.moveTo(-6, -6.3)
    ctx.lineTo(0, -8.5)
    ctx.quadraticCurveTo(3, -6.3, 4, -1.5)
    ctx.lineTo(2.4, 1.7)
    ctx.lineTo(3.4, 4.1)
    ctx.quadraticCurveTo(6, 6.1, 6.5, 8.3)
    ctx.lineTo(-2.2, 5.6)
    ctx.closePath()
    ctx.fillStyle = partFor('dye', dye)?.swatch ?? '#433345'
    ctx.fill()
    ctx.fillStyle = hair === 10 ? '#1d10366b' : '#4e231ea0'
    ctx.fill()
    ctx.restore()
  }
  nearEar(ctx, p, parts.skin)
  if (ownGlasses) {
    const span = p.far.frame.x + p.far.frame.rx - p.ear.x
    ctx.drawImage(ownGlasses.image, ...ownGlasses.rect, p.ear.x - 2.3, p.eyeY - 12, span + 5.3, 23)
  } else if (specs !== 'none') {
    eyewear(ctx, p, specs === 'square')
  }
  ctx.restore()
}
