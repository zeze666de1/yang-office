import { prepareParts, preparingParts } from '../expressions/materials'
import {
  drawFigure,
  expressionSeed,
  frameKey,
  phase,
  speakingAt,
  type Pose
} from '../expressions/rig'
import type { AssetLibrary } from '../assets/types'
import { stateOf } from '../scene/layout'
import { actorFigure, actorFrame, type Actor } from './cast'
import { facing, working } from './blocking'
import type { Room } from './room'

type Layer = { canvas: HTMLCanvasElement; key: string; revision: number; refresh: () => void }
const actors = new WeakMap<Actor, Layer>()
const libraries = new WeakMap<Actor, AssetLibrary>()
const turns = new WeakMap<Actor, number>()

// Resolve a 2x portrait once. A much larger source can skip thin outlines
// between samples, especially on small glasses and pale hair.
const sheets = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
export const drawSampledFigure: typeof drawFigure = (canvas, figure, pose, library, invalidate) => {
  if (canvas.width > 128) {
    return drawFigure(canvas, figure, pose, library, invalidate)
  }
  let sheet = sheets.get(canvas)
  if (!sheet) {
    sheet = document.createElement('canvas')
    sheets.set(canvas, sheet)
  }
  if (sheet.width !== canvas.width * 2) {
    sheet.width = sheet.height = canvas.width * 2
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || !drawFigure(sheet, figure, pose, library, invalidate)) {
    return false
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(sheet, 0, 0, canvas.width, canvas.height)
  return true
}

// Pixi hides the backup node. Measure its visible stage once per resize, not
// every walking frame. One texture size covers the 18–20% tall room sprites.
const stages = new WeakMap<HTMLElement, { size: number; redraw: () => void }>()
function textureSize(node: HTMLElement, redraw: () => void) {
  const stage = node.closest<HTMLElement>('.yp-stage')
  if (!stage || typeof ResizeObserver === 'undefined') {
    return 256
  }
  const prior = stages.get(stage)
  if (prior) {
    prior.redraw = redraw
    return prior.size
  }
  const measure = () => {
    const pixels = stage.getBoundingClientRect().height * window.devicePixelRatio
    return pixels > 0 ? Math.min(256, Math.max(48, Math.round(pixels / 5))) : 256
  }
  const view = { size: measure(), redraw }
  stages.set(stage, view)
  const resize = () => {
    const size = measure()
    if (view.size !== size) {
      view.size = size
      view.redraw()
    }
  }
  new ResizeObserver(resize).observe(stage, { box: 'device-pixel-content-box' })
  stage.addEventListener('transitionend', (event) => {
    if (event.target === stage && event.propertyName === 'transform') {
      resize()
    }
  })
  return view.size
}

type ExpressionSnapshot = Required<Pick<Pose, 'blink' | 'inhale' | 'speak'>> & {
  wing: number
  visit: Actor['visitPose']
}

// A close-up watches the live actor. Changing speakers must not restart a second
// blink or mouth clock. Nothing is published through the room's React snapshot.
class ExpressionClock {
  private listeners = new Set<() => void>()
  private current: ExpressionSnapshot = {
    blink: false,
    inhale: false,
    speak: false,
    wing: 0,
    visit: undefined
  }
  snapshot = () => this.current
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  set({ blink = false, inhale = false, speak = false, visit }: Pose, wing = 0) {
    const prior = this.current
    if (
      prior.blink !== blink ||
      prior.inhale !== inhale ||
      prior.speak !== speak ||
      prior.wing !== wing ||
      prior.visit !== visit
    ) {
      this.current = { blink, inhale, speak, wing, visit }
      this.listeners.forEach((notify) => notify())
    }
  }
}

const clocks = new WeakMap<Actor, ExpressionClock>()
const still = new ExpressionClock()
export function expressionClock(actor?: Actor) {
  if (!actor) {
    return still
  }
  let clock = clocks.get(actor)
  if (!clock) {
    clock = new ExpressionClock()
    clocks.set(actor, clock)
  }
  return clock
}

export function wingFrame(actor: Actor, time: number, quiet: boolean) {
  return actor.person?.fairy && actor.visitPose
    ? actor.visitPose === 'rise'
      ? 1
      : 2
    : actorFrame(actor, time, quiet)
}

export function beginLine(room: Room, id?: string) {
  const actor = id ? room.people.get(id) : room.boss
  if (!actor || room.quiet || room.paused) {
    return
  }
  turns.set(actor, room.time)
  return () => {
    turns.delete(actor)
  }
}

export function setActorLibrary(actor: Actor, library: AssetLibrary | null) {
  if (library) {
    libraries.set(actor, library)
  } else {
    libraries.delete(actor)
  }
  actors.get(actor)?.refresh()
}

export function figureFrame(actor: Actor) {
  const current = actors.get(actor)
  return current?.key && !actor.person?.fairy ? current : undefined
}

export function prepareFigures(signal: AbortSignal, render: () => void) {
  void prepareParts()
    .then(() => {
      if (!signal.aborted) {
        render()
      }
    })
    .catch(() => {})
}

export function paintFigure(actor: Actor, room: Room, node: HTMLElement, redraw: () => void) {
  const person = actor.person ?? { id: 'office-owner', department: '', name: '老板' }
  let layer = actors.get(actor)
  const visit = actor.visitPose
  if (person.fairy) {
    expressionClock(actor).set({ motion: 'idle', visit }, wingFrame(actor, room.time, room.quiet))
    node.removeAttribute('data-preparing')
    if (layer) {
      layer.canvas.remove()
      actors.delete(actor)
      node.removeAttribute('data-dressed')
    }
    return false
  }
  const size = textureSize(node, redraw)
  if (!layer || layer.canvas.width !== size) {
    // Pixi binds the texture dimensions to its canvas resource.
    layer?.canvas.remove()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    layer = { canvas, key: '', revision: layer?.revision ?? 0, refresh: redraw }
    actors.set(actor, layer)
  }
  const { id } = person
  const walking = actor.path.length > 0
  const activity = [person.mood, person.activity].join(' ')
  const drawing = /描云边|调色|色卡|画稿/.test(activity)
  const atWork = working(actor)
  const pastime = drawing || /核账|翻手册|修理|拧螺丝/.test(activity)
  const passing = room.action?.kind === 'handoff' && room.hold !== undefined
  const elapsed = room.time - (room.hold ?? room.time)
  const receiving = passing && !actor.person && elapsed >= 0.22
  const giving =
    !walking &&
    (visit
      ? visit === 'give'
      : (!atWork && person.handoff?.kind === 'delivery') || (passing && room.target === id))
  const seated = visit
    ? visit !== 'rise'
    : !!person.seatId &&
      !walking &&
      !actor.visitor &&
      !person.handoff &&
      Math.hypot(actor.foot[0] - actor.desk[0], actor.foot[1] - actor.desk[1]) < 1.5
  const addressed =
    !walking &&
    (actor.person ? room.target === id && (!!room.chat || room.hold !== undefined) : !!room.chat)
  const active =
    !addressed && (atWork || (pastime && !walking && !person.handoff && !actor.visitor))
  const start = turns.get(actor)
  // Reduced motion skips the timed mouth shapes, but the current employee
  // still delivers the displayed line rather than listening to themselves.
  const speaking = !!room.chat && !walking && (room.quiet ? room.chat === id : start !== undefined)
  const upright = person.handoff?.kind === 'request' || stateOf(person.status) === 'blocked'
  const pose: Pose = {
    motion: walking
      ? 'walk'
      : giving || receiving
        ? 'give'
        : active
          ? 'work'
          : speaking
            ? 'speak'
            : addressed
              ? 'listen'
              : seated
                ? 'sit'
                : 'idle',
    mood: upright
      ? 'puzzled'
      : speaking
        ? 'speak'
        : active
          ? 'work'
          : addressed || person.handoff
            ? 'listen'
            : /开心|喜上眉梢|雀跃|兴奋/.test(person.mood ?? '')
              ? 'happy'
              : 'listen',
    seated,
    visit,
    carrying: walking && !!person.handoff,
    exchange: receiving
      ? 'receive'
      : passing && room.target === id && elapsed >= 0.12
        ? 'release'
        : undefined,
    direction: facing(actor) ? -1 : 1,
    beat: addressed || passing ? undefined : actor.gesture,
    step: walking ? 1 + (Math.floor(actor.walking / 2.5) % 4) : 0,
    ...(!room.quiet && !room.paused && phase(room.time, expressionSeed(id), active)),
    speak:
      speaking &&
      !room.quiet &&
      !room.paused &&
      start !== undefined &&
      speakingAt(room.time - start)
  }
  expressionClock(actor).set(pose)
  const figure = actorFigure(actor)
  if (drawing) {
    figure.role = 1
  }
  const library = libraries.get(actor)
  const key = frameKey(figure, pose, library)
  const changed = layer.key !== key
  if (changed) {
    const current = layer
    current.refresh = () => {
      current.key = ''
      redraw()
    }
    if (!drawSampledFigure(layer.canvas, figure, pose, library, current.refresh)) {
      // Keep Pixi and the DOM on the same canvas while the real layers decode.
      // Show the old action sheet only if loading actually failed.
      const pending = preparingParts()
      node.toggleAttribute('data-preparing', pending)
      layer.key = pending ? 'preparing' : ''
      return false
    }
    node.removeAttribute('data-preparing')
    layer.key = key
    layer.revision++
  }
  if (layer.canvas.parentNode !== node) {
    if (!actor.person && !node.querySelector('.yp-compass')) {
      const ring = document.createElement('span')
      ring.className = 'yp-compass'
      ring.style.zIndex = '-1'
      node.prepend(ring)
    }
    node.appendChild(layer.canvas)
  }
  node.dataset.dressed = ''
  node.dataset.posture = seated ? 'seated' : pose.motion
  return changed
}
