import { choreograph, facing } from './blocking'
import { fairyFilter } from '../growth/wardrobe'
import type { ExpressionArt } from '../expressions'
import { actorFrame, fallbackArt, flipped, spriteSize, type Actor } from './cast'
import type { Room } from './room'
import { actionSheets, sheetStyle, type ActionSheets } from './performance'

function bind(
  room: Room,
  actor: Actor,
  node: HTMLElement,
  fallback: HTMLElement,
  sheets: ActionSheets
) {
  let last = ''
  let frame: number | ExpressionArt = -1
  fallback.style.filter = (actor.person?.fairy && fairyFilter(actor.person.uniform?.hue)) || ''
  sheets.preload(actor)
  return () => {
    const [x, y] = actor.foot
    const size = spriteSize(actor)
    const left = facing(actor)
    const pose = sheets.pose(actor)
    const key = [
      !!pose,
      x,
      y,
      size,
      left,
      actor.frame !== 0,
      actor.avatar,
      actor.visitor,
      actor.gesture,
      !!actor.partner
    ].join(',')
    const changed = last !== key
    if (changed) {
      last = key
      for (const el of [node, fallback]) {
        el.style.left = `${x}%`
        el.style.top = `${y}%`
        el.style.width = `${size / 1.5}%`
        el.style.height = `${size}%`
        el.style.zIndex = String(Math.round(y * 100) + 1)
        el.dataset.walk = String(actor.frame !== 0)
        el.dataset.face = left ? 'left' : 'right'
        el.dataset.cue = actor.partner ? 'team' : actor.gesture !== undefined ? 'act' : 'idle'
      }
      fallback.style.transform = (pose ? left : flipped(actor, left)) ? 'scaleX(-1)' : ''
      if (pose && actor.gesture !== undefined) {
        node.dataset.pose = String(actor.gesture)
      } else {
        delete node.dataset.pose
      }
      node.style.setProperty('--play-x', String(x))
      node.style.setProperty('--play-y', String(y))
    }
    const current = actorFrame(actor, room.time, room.quiet)
    const view = pose ?? current
    if (frame !== view) {
      frame = view
      Object.assign(fallback.style, pose ? sheetStyle(pose) : fallbackArt(actor, current))
      return true
    }
    return changed || (!room.quiet && (actor.visitor === 'knock' || !!actor.person?.fairy))
  }
}

export function animate(host: HTMLDivElement, room: Room) {
  const controller = new AbortController()
  let paint: (() => void) | undefined
  let refresh: (() => boolean)[] = []
  let timer = 0
  let last = 0

  function frame() {
    choreograph(room)
    let dirty = false
    for (const write of refresh) {
      if (write()) {
        dirty = true
      }
    }
    if (dirty) {
      paint?.()
    }
  }

  const sheets = actionSheets(controller.signal, frame)

  function tick(now: number) {
    if (controller.signal.aborted || document.hidden || room.paused || room.quiet) {
      timer = 0
      return
    }
    const fast =
      room.action || [...room.people.values()].some((a) => a.path.length || a.visitor === 'knock')
    if (!last || now - last >= (fast ? 31 : 72)) {
      room.tick(last ? Math.min((now - last) / 1000, 0.1) : 0)
      last = now
      frame()
    }
    if (timer) {
      timer = requestAnimationFrame(tick)
    }
  }

  function resume() {
    if (document.hidden || room.paused || room.quiet) {
      cancelAnimationFrame(timer)
      timer = 0
      last = 0
    } else if (!timer) {
      timer = requestAnimationFrame(tick)
    }
  }

  function sync() {
    const overlays = host.querySelectorAll<HTMLElement>('[data-play-pawn]')
    const sprites = host.querySelectorAll<HTMLElement>('[data-play-figure]')
    const actors = [room.boss, ...room.people.values()]
    if (actors.length !== overlays.length || actors.length !== sprites.length) {
      return
    }
    refresh = actors.map((actor, i) => bind(room, actor, overlays[i], sprites[i], sheets))
    frame()
    resume()
  }

  document.addEventListener('visibilitychange', resume, { signal: controller.signal })
  void import('./pixi.mjs')
    .then(({ drawRoom }) =>
      controller.signal.aborted ? undefined : drawRoom(host, room, controller.signal, sheets)
    )
    .then((run) => {
      paint = run
    })
    .catch(() => {
      if (!controller.signal.aborted) {
        host.removeAttribute('data-live')
      }
    })
  return {
    sync,
    dispose() {
      controller.abort()
      cancelAnimationFrame(timer)
    }
  }
}
