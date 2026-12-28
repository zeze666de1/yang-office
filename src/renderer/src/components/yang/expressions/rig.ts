import { faceSampleZoom } from './face-geometry'
import { drawOriginalPortrait, drawOriginalStance } from './original-cast'
import { swatchGrip } from './swatch-grip'
import { pins } from './atlas'
import { quarters } from './quarters'
import type { FaceManner } from './face-styles'
import { installedArt, material, prepareArt, preparingParts } from './materials'
import { takeMiniDecode } from './mini-hair'
import { lookKey, type Look, type LookSlot } from './catalogue'
import type { AssetLibrary } from '../assets/types'
import type { PortraitMood } from './index'

export type Motion = 'idle' | 'walk' | 'sit' | 'work' | 'give' | 'listen' | 'speak'
export type Figure = {
  id: string
  avatar: number
  parts?: Look
  role?: number
  manner?: FaceManner
  fitManner?: FaceManner
  maintenance?: boolean
  pin?: string
}

export type Pose = {
  builtin?: LookSlot | 'set'
  motion: Motion
  mood?: PortraitMood
  step?: number
  beat?: number
  seated?: boolean
  close?: boolean
  blink?: boolean
  inhale?: boolean
  speak?: boolean
  direction?: number
  visit?: 'sit' | 'ready' | 'give' | 'rise'
  exchange?: 'release' | 'receive'
  carrying?: boolean
}

// Offset each person's eyes independently, including names and IDs of the same length.
export function expressionSeed(id: string) {
  let value = 0
  for (let i = 0; i < id.length; i += 1) {
    value = (31 * value + id.charCodeAt(i)) % 607
  }
  return value / 100
}

export function phase(time: number, seed: number, focused = false) {
  const ticks = Math.floor((time + seed) * 12)
  const interval = (focused ? 72 : 46) + (Math.floor(seed * 10) % 27)
  return {
    blink: ticks % interval === 1,
    inhale: ticks % 46 < 21
  }
}

export function speakingAt(seconds: number) {
  return (
    seconds >= 0 &&
    seconds < 0.78 &&
    (seconds < 0.14 || (seconds > 0.28 && seconds < 0.44) || seconds > 0.65)
  )
}

export function frameKey(figure: Figure, pose: Pose, library?: AssetLibrary | null) {
  return [
    figure.id,
    figure.avatar,
    figure.maintenance,
    figure.role,
    figure.manner,
    figure.fitManner,
    figure.pin,
    lookKey(figure.parts),
    library?.companyId,
    library?.revision,
    pose.motion,
    pose.mood,
    pose.step,
    pose.beat,
    pose.seated,
    pose.close,
    pose.blink,
    pose.inhale,
    pose.speak,
    pose.direction,
    pose.builtin,
    pose.visit,
    pose.exchange,
    pose.carrying
  ].join('|')
}

export function portraitMood(parts: Look | undefined, mood?: PortraitMood) {
  const chosen = parts?.face
  if (
    (!mood || mood === 'listen') &&
    (chosen === 'listen' ||
      chosen === 'work' ||
      chosen === 'happy' ||
      chosen === 'speak' ||
      chosen === 'puzzled')
  ) {
    return chosen
  }
  return mood ?? 'listen'
}

const pixelFrames = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

// Render a complete sprite on one shared pixel grid. A close-up keeps its
// own density so its eyes can still move independently of the glasses.
export function drawFigure(
  canvas: HTMLCanvasElement,
  figure: Figure,
  pose: Pose,
  library?: AssetLibrary | null,
  invalidate?: (pending?: Promise<void>) => void
) {
  const target = canvas.getContext('2d', { willReadFrequently: true })
  const density = pose.close ? 208 : 168
  const size = Math.min(canvas.width, density)
  let sheet = pixelFrames.get(canvas)
  if (!sheet) {
    sheet = document.createElement('canvas')
    pixelFrames.set(canvas, sheet)
  }
  if (sheet.width !== size) {
    sheet.width = sheet.height = size
  }
  const ctx = sheet.getContext('2d', { willReadFrequently: true })
  if (
    !target ||
    !ctx ||
    preparingParts() ||
    !material('lap', 0) ||
    !material('reach', 0) ||
    !material('calm', 0) ||
    !material('caps', 0) ||
    !material('portraits', 0) ||
    !material('motion', 0) ||
    !material('serviceWear', 0) ||
    !material('ledgerWear', 0) ||
    !material('crewWear', 0) ||
    !material('pins', 0) ||
    !material('stride', 0) ||
    !material('offer', 0) ||
    !material('props', 0) ||
    !material('features', 0)
  ) {
    return false
  }
  const { id } = figure
  const { beat, step = 0 } = pose
  const working = pose.motion === 'work' || pose.motion === 'give'
  const custom = (slot: LookSlot) => {
    if (pose.builtin === slot || pose.builtin === 'set') {
      return
    }
    const frame =
      library?.frame({ botId: id, part: slot }, beat ?? step) ??
      (slot === 'prop' && working ? library?.frame({ botId: id, part: 'action' }, beat ?? 0) : null)
    if (!frame) {
      return
    }
    const art = installedArt(frame)
    if (!art && invalidate) {
      void prepareArt(frame.url)
        .then(() => {
          if (installedArt(frame)) {
            invalidate()
          }
        })
        .catch(() => {})
    }
    return art
  }

  const resting =
    !pose.visit &&
    !pose.carrying &&
    (pose.motion === 'idle' || pose.motion === 'walk' || pose.motion === 'sit')
  const mood = !pose.mood || resting ? portraitMood(figure.parts, pose.mood) : pose.mood
  if (pose.close || pose.motion === 'idle' || pose.motion === 'walk' || pose.motion === 'work') {
    target.save()
    target.clearRect(0, 0, canvas.width, canvas.height)
    target.imageSmoothingEnabled = true
    target.imageSmoothingQuality = 'high'
    const grip = swatchGrip(figure, pose, mood, custom)
    const actor = grip?.base ?? figure
    const shown = pose.close
      ? drawOriginalPortrait(target, actor, mood, custom, pose)
      : drawOriginalStance(target, actor, { ...pose, mood }, custom)
    if (shown && grip) {
      grip.paint(target)
    }
    if (shown && pose.close) {
      const pin = pins.indexOf(figure.pin ?? figure.parts?.pin ?? '')
      const badge = custom('pin') ?? (pin !== -1 ? material('pins', pin) : undefined)
      if (badge) {
        const unit = canvas.width / 256
        target.drawImage(badge.image, ...badge.rect, 90 * unit, 163 * unit, 28 * unit, 28 * unit)
      }
    }
    target.restore()
    if (shown) {
      const pending = pose.close && takeMiniDecode(canvas)
      if (pending && invalidate) {
        invalidate(pending)
        return false
      }
      return true
    }
  }

  ctx.save()
  ctx.clearRect(0, 0, size, size)
  ctx.scale(size / 256, size / 256)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (pose.close) {
    // The face selector has just 50 px. Use more of its frame for the eyes
    // and mouth, without changing the crop of a badge or a conversation.
    const zoom =
      pose.builtin === 'face' || pose.builtin === 'visage' ? faceSampleZoom(figure) : 1.61
    ctx.translate(128, 0)
    ctx.scale(zoom, zoom)
    ctx.translate(-128, 0)
  }
  // Badges pass the resolved preference. A room actor receives an explicit
  // work or question cue when the corresponding head gesture is needed.
  const restingFace = mood === figure.parts?.face && (pose.mood !== mood || !!pose.close)
  const original = quarters(ctx, figure, { ...pose, mood, restingFace }, custom)
  ctx.restore()
  target.save()
  target.clearRect(0, 0, canvas.width, canvas.height)
  // The first-edition portraits already contain their own ink and antialiased edges.
  // Applying the indexed-layer contrast pass again turns small cheek shadows into blocks.
  if (original) {
    target.imageSmoothingEnabled = true
    target.imageSmoothingQuality = 'high'
    target.drawImage(sheet, 0, 0, canvas.width, canvas.height)
    target.restore()
    return true
  }
  target.imageSmoothingEnabled = false
  // A light contour and a small number of brightness levels keep the fine
  // clusters separate at 1x, without treating the whites of the eyes as ink.
  const frame = ctx.getImageData(0, 0, size, size)
  const rgba = frame.data
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 80) {
      rgba[i + 3] = 0
      continue
    }
    const edge = rgba[i + 3] < 200
    const light = (rgba[i] * 3 + rgba[i + 1] * 5 + rgba[i + 2] * 2) / 10
    const delta = Math.round(((light - 145) * 1.12) / 16) * 16 + 145 - light
    for (let c = 0; c < 3; c++) {
      rgba[i + c] = (rgba[i + c] + delta) * (edge ? 0.7 : 1)
    }
    rgba[i + 3] = 255
  }
  ctx.putImageData(frame, 0, 0)
  target.drawImage(sheet, 0, 0, canvas.width, canvas.height)
  target.restore()
  return true
}
