import type { Figure, Pose } from './rig'
import { portrait } from './face-paint'
import { drawOriginalHead } from './original-cast'
import { trimUniform } from './uniform-trim'
import { partFor, type LookSlot } from './catalogue'
import { material, uniforms } from './materials'
import { drawCarryingStep, drawNearPass, drawUniformStep, walkingCell } from './gait'
import { cuts as sourceCuts } from './slices'
import {
  bodyAnchors,
  pins,
  tools,
  holds,
  exchange,
  passingNeck,
  presentingNeck,
  lapNeck,
  lapArm,
  calmNeck,
  reachNeck
} from './atlas'
type Art = NonNullable<ReturnType<typeof material>>
type Surface = CanvasRenderingContext2D
type Override = (slot: LookSlot) => Art | undefined
type ExpressionPose = Pose & { restingFace: boolean }
function place(ctx: Surface, art: Art, x: number, y: number, width: number, height?: number) {
  ctx.drawImage(art.image, ...art.rect, x, y, width, height ?? (width * art.rect[3]) / art.rect[2])
}
export function quarters(ctx: Surface, figure: Figure, pose: ExpressionPose, custom: Override) {
  const { parts = {} } = figure
  const base = figure.maintenance ? 12 : figure.avatar
  const coat = partFor('coat', parts.coat)?.index ?? base
  const [sheet, row, ...collars] = bodyAnchors[coat]
  const walking = pose.motion === 'walk'
  const seated = !walking && (pose.seated || pose.motion === 'sit')
  const override =
    pose.motion === 'give' || pose.visit || pose.carrying ? undefined : custom('prop')
  const duty =
    tools[figure.maintenance || figure.role === 9 ? 12 : (figure.role ?? base)] ?? tools[base]
  const tool =
    pose.motion === 'give' || pose.carrying || pose.visit === 'ready'
      ? 'mail'
      : pose.visit
        ? undefined
        : (parts.prop ?? (pose.motion === 'work' ? duty : undefined))
  const job = pose.motion === 'work' && tool === tools[coat] && !override
  // The regular seated cell has both palms in the lap.
  const garment = custom('coat')
  const reading =
    seated &&
    job &&
    coat === 4 &&
    base === coat &&
    !pose.visit &&
    !pose.close &&
    !parts.prop &&
    !parts.coat &&
    !garment &&
    !pose.exchange &&
    !pose.carrying
  const held = !walking && (!!override || (!!tool && tool !== 'none')) && (!job || reading)
  const stride = pose.step ?? 1
  const pass = walking && (stride === 2 || stride === 4)
  const crossing = walking && stride === (pose.direction === -1 ? 1 : 3)
  const neutral = !walking && !seated && pose.motion !== 'give' && pose.motion !== 'work'
  const calm = neutral && (!held || !!pose.close || pose.visit === 'rise')
  // A seated work cell includes its own equipment. Don't borrow the coat's job.
  const talking = pose.motion === 'listen' || pose.motion === 'speak'
  const restHands =
    seated &&
    !pose.visit &&
    !held &&
    !job &&
    (talking || parts.prop === 'none' || tools[coat] !== duty)
  const lap = seated && (held || !!pose.visit || restHands)
  const column = walking ? 1 : seated ? 2 : job ? 3 : 0
  const layer = pass
    ? 'stride'
    : crossing
      ? 'reach'
      : lap
        ? 'lap'
        : calm
          ? 'calm'
          : held
            ? 'offer'
            : sheet
  const cell = layer === sheet ? row * 4 + column : exchange[coat]
  const offering = held && !calm
  const poseIndex = walking
    ? walkingCell(stride, pose.direction)
    : offering
      ? seated
        ? 9
        : 8
      : column
  const uniformIndex = coat === 4 ? poseIndex : coat === 2 ? 4 + poseIndex : -1
  const uniform =
    uniformIndex < 0 ? undefined : material('uniform', uniformIndex, parts.fabric, parts.skin)
  const neck = uniform
    ? uniforms[uniformIndex].neck
    : pass
      ? passingNeck[exchange[coat]]
      : crossing
        ? reachNeck[exchange[coat]]
        : lap
          ? lapNeck[exchange[coat]]
          : calm
            ? calmNeck[exchange[coat]]
            : held
              ? presentingNeck[exchange[coat]]
              : collars[column]
  const body =
    uniform && !garment && !override
      ? trimUniform(figure, uniformIndex, uniform)
      : (uniform ?? material(layer, cell, parts.fabric, parts.skin)!)
  const [sx, sy, width, height] = uniform ? uniforms[uniformIndex].rect : sourceCuts[layer][cell]
  const tilt = job && coat === 1 && !seated ? 17 : job && coat === 8 && !seated ? 15 : 0
  const scale = (seated ? 126 : pass ? 144 : coat === 2 ? 146 : 141) / (height - tilt)
  const breadth = uniform ? (coat === 4 ? 1.16 : 1.08) : 1
  const horizontal = scale * breadth
  const top = 254 - scale * height
  const collar = top + tilt * scale
  const reach = !reading && (lap || (held && !calm))
  const anchor = job && coat === 12 && !seated ? 149 : reach ? 119 : 128
  const dx = anchor - (neck - sx) * horizontal
  const beat = (pose.beat ?? 1) - 1
  ctx.save()
  if (pose.direction === -1) {
    ctx.translate(256, 0)
    ctx.scale(-1, 1)
  }
  const grip = holds.indexOf(tool ?? '')
  const [elbowX, elbowY, palmX, palmY] = lapArm[exchange[coat]]
  const openPalm = pose.motion === 'speak' && !pose.close
  const restAngle = openPalm ? (figure.manner === 'cute' ? 0.72 : 1.22) : 1.82
  const bend =
    pose.visit === 'sit' ? 0.88 : pose.visit === 'ready' ? 0.5 : restHands ? restAngle : 0
  const pivotX = dx + (elbowX - sx) * scale
  const pivotY = top + (elbowY - sy) * scale
  // Use the transparent gap in uniform 9 to pivot the book and sleeve together.
  const turnSleeve = () => {
    const x = dx + (668 - sx) * horizontal
    const y = top + (165 - sy) * scale
    ctx.translate(x, y)
    ctx.rotate(-beat * 0.065)
    ctx.translate(-x, -y)
  }
  const showBody = () => {
    if (reading && uniform && beat) {
      const x = dx + (674 - sx) * horizontal
      const y = top + (116 - sy) * scale
      const h = 88 * scale
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, 256, 256)
      ctx.rect(x, y, 80, h)
      ctx.clip('evenodd')
      place(ctx, body, dx, top, width * horizontal, height * scale)
      ctx.restore()
      ctx.save()
      turnSleeve()
      ctx.beginPath()
      ctx.rect(x - 1.5, y, 80, h)
      ctx.clip()
      place(ctx, body, dx, top, width * horizontal, height * scale)
      ctx.restore()
      return
    }
    if (uniform || !lap || !bend) {
      place(ctx, body, dx, top, width * horizontal, height * scale)
      return
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, 256, 256)
    ctx.rect(pivotX + 3, pivotY - 33, 80, restHands ? 53 : 46)
    ctx.clip('evenodd')
    place(ctx, body, dx, top, width * scale)
    ctx.restore()
    ctx.save()
    ctx.translate(pivotX, pivotY)
    if (restHands) {
      ctx.scale(0.78, 0.72)
    }
    ctx.rotate(bend)
    ctx.beginPath()
    ctx.rect(-4, -33, 84, restHands ? 53 : 46)
    ctx.clip()
    place(ctx, body, dx - pivotX, top - pivotY, width * scale)
    ctx.restore()
  }
  const item = walking
    ? (override ?? (grip === -1 ? undefined : material('props', 10 + grip)))
    : undefined
  if (uniform && walking) {
    drawUniformStep(ctx, { coat, poseIndex, body, dx, top, horizontal, scale, parts, item, grip })
  } else if (item) {
    drawCarryingStep(ctx, {
      coat,
      poseIndex,
      body,
      dx,
      top,
      anchor,
      width,
      height,
      scale,
      parts,
      item,
      grip
    })
  } else if (walking && poseIndex === 0) {
    ctx.save()
    ctx.translate(anchor, top)
    ctx.scale(scale, scale)
    drawNearPass(ctx, coat, parts)
    ctx.restore()
  } else {
    showBody()
  }
  if (garment) {
    place(ctx, garment, anchor - 40, collar, 80, 75)
  }
  const pin = pins.indexOf(figure.pin ?? parts.pin ?? '')
  const badge = custom('pin') ?? (pin !== -1 ? material('pins', pin) : null)
  if (badge) {
    place(ctx, badge, anchor - (pose.direction === -1 ? 1 : 16), collar + 17, 18, 18)
  }
  ctx.save()
  const density = pose.close ? ctx.getTransform().d : 1
  const breath = pose.inhale ? Math.round(density) / density : 0
  ctx.translate(anchor + (seated ? 4 : 0), collar - breath - 2)
  const bow =
    pose.visit === 'rise'
      ? 0.13
      : pose.visit === 'give'
        ? 0.03
        : seated
          ? 0.12
          : job && coat === 12
            ? 0.22
            : job && coat === 4
              ? 0.15
              : pose.mood === 'work' && !pose.restingFace
                ? 0.06
                : !pose.close && pose.speak && pose.mood === 'speak'
                  ? 0.025
                  : 0
  ctx.rotate(pose.mood === 'puzzled' && !pose.restingFace ? -0.09 : bow + beat * 0.028)
  ctx.scale(1.07, 1.11)
  // The roll on the engineering pack sits above the collar on the stride,
  // seated and work sheets. Anchor the chin to the neckline, not the paper.
  const highPack = coat === 7 && (seated || walking || job)
  const original = drawOriginalHead(ctx, figure, pose, custom, highPack ? 11 : 4)
  if (!original) {
    portrait(ctx, figure, pose, base, custom)
  }
  ctx.restore()
  if (held && !pose.exchange && (grip !== -1 || override)) {
    const art = override ?? material('props', 10 + grip)!
    const length = reading ? 33 : pose.motion === 'give' || grip === 1 ? 53 : 43
    const tall = Math.min(45, (length * art.rect[3]) / art.rect[2])
    ctx.save()
    if (uniform && offering) {
      if (reading) {
        turnSleeve()
      }
      const handX = coat === 4 ? (seated ? 740 : 350) : seated ? 744 : 352
      const handY = coat === 4 ? (seated ? 150 : 133) : seated ? 593 : 575
      ctx.translate(dx + (handX - sx) * horizontal, top + (handY - sy) * scale)
      ctx.rotate(-0.08 + (reading ? 0 : beat * 0.06))
      place(ctx, art, -length / 2, -tall + (reading ? 7 : 4), length, tall)
    } else if (lap) {
      ctx.translate(pivotX, pivotY)
      ctx.rotate(bend)
      ctx.translate((palmX - elbowX) * scale, (palmY - elbowY) * scale)
      ctx.rotate(-bend - 0.08)
      place(ctx, art, -length / 2, -tall + 2, length, tall)
    } else if (calm) {
      ctx.translate(uniform ? anchor + 24 : dx + width * scale - 10, collar + (uniform ? 70 : 90))
      ctx.rotate(-0.15)
      place(ctx, art, -length / 3, -tall / 4, length, tall)
    } else {
      ctx.translate(dx + width * scale - 16, collar + 30)
      ctx.rotate(
        (pose.motion === 'work' || pose.motion === 'give' ? beat * 0.1 : 0) +
          (pose.motion === 'work' ? -0.14 : 0)
      )
      place(ctx, art, -length / 2, -tall + 1, length, tall)
    }
    ctx.restore()
  }
  ctx.restore()
  return original
}
