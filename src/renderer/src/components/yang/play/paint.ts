import { choreograph, facing, tickFrame } from './blocking'
import { fairyFilter } from '../growth/wardrobe'
import type { ExpressionArt } from '../expressions'
import { fallbackArt, flipped, spriteSize, type Actor } from './cast'
import type { Room } from './room'
import { actionSheets, sheetStyle, type ActionSheets } from './performance'
import { paintFigure, prepareFigures, figureFrame, wingFrame } from './figure'
import { placeHandset, placeMail, sideLane } from './mail-slot'
import { pawnLabels } from './labels'
import { actorDepth } from '../rooms/stage'

// Only return transparent rows above seated hair to an action behind the actor.
function seatClip(room: Room, actor: Actor, canvas: HTMLCanvasElement) {
  const [x, y] = actor.foot
  const size = spriteSize(actor)
  const overlap = room.fixtures.some(
    ({ piece, zone: [a, b, w, h] }) =>
      piece &&
      room.space?.anchors.has(piece.instanceId) &&
      a < x + size * 0.22 &&
      a + w > x - size * 0.22 &&
      b < y - size * 0.8 &&
      b + h > y - size
  )
  const ctx = overlap && canvas.getContext('2d')
  if (!ctx) {
    return ''
  }
  const { width, height } = canvas
  try {
    const { data } = ctx.getImageData(0, 0, width, Math.ceil(height / 5))
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] >= 8) {
        // .yp-hit spans 4% to 99% of the square. Ignore faint resampling noise.
        const top = (Math.floor(i / (4 * width)) / height) * 100
        return top > 4 ? `inset(${(top - 4) / 0.95}% -100% -100%)` : ''
      }
    }
  } catch {
    // An unreadable custom texture keeps the full target.
  }
  return ''
}

function bind(
  host: HTMLElement,
  room: Room,
  actor: Actor,
  node: HTMLElement,
  fallback: HTMLElement,
  sheets: ActionSheets,
  redraw: () => void
) {
  let last = ''
  let frame: number | ExpressionArt = -1
  const hit = node.querySelector<HTMLElement>('.yp-hit')
  fallback.style.filter = (actor.person?.fairy && fairyFilter(actor.person.uniform?.hue)) || ''
  sheets.preload(actor)
  return () => {
    const [x, y] = actor.foot
    const size = spriteSize(actor)
    const left = facing(actor)
    const repainted = paintFigure(actor, room, fallback, redraw)
    const figure = figureFrame(actor)
    const dressed = !!figure
    const pose = sheets.pose(actor)
    const key = [
      !!pose,
      dressed,
      x,
      y,
      size,
      left,
      actor.frame !== 0,
      actor.avatar,
      actor.visitor,
      actor.visitPose,
      actor.gesture,
      !!actor.partner
    ].join(',')
    const changed = last !== key
    if (hit && (changed || repainted)) {
      const clip =
        figure && fallback.dataset.posture === 'seated' && !actor.visitor && !hit.childElementCount
          ? seatClip(room, actor, figure.canvas)
          : ''
      if (hit.style.clipPath !== clip) {
        hit.style.clipPath = clip
      }
    }
    if (changed) {
      last = key
      const depth = actorDepth(host, room, actor)
      for (const el of [node, fallback]) {
        el.style.left = `${x}%`
        el.style.top = `${y}%`
        el.style.width = `${size / 1.5}%`
        el.style.height = `${size}%`
        el.style.zIndex = String(Math.round((el === fallback ? depth : y) * 100) + 1)
        el.dataset.walk = String(actor.frame !== 0)
        el.dataset.face = left ? 'left' : 'right'
        el.dataset.cue = actor.partner ? 'team' : actor.gesture !== undefined ? 'act' : 'idle'
        if (actor.visitPose) {
          el.dataset.visitPose = actor.visitPose
        } else {
          delete el.dataset.visitPose
        }
      }
      fallback.style.transform =
        !dressed && (pose ? left : flipped(actor, left)) ? 'scaleX(-1)' : ''
      if (pose && actor.gesture !== undefined) {
        node.dataset.pose = String(actor.gesture)
      } else {
        delete node.dataset.pose
      }
      node.style.setProperty('--play-x', String(x))
      node.style.setProperty('--play-y', String(y))
    }
    const current = wingFrame(actor, room.time, room.quiet)
    const view = pose ?? current
    if (frame !== view) {
      frame = view
      Object.assign(fallback.style, pose ? sheetStyle(pose) : fallbackArt(actor, current))
      return true
    }
    return (
      changed || repainted || (!room.quiet && (actor.visitor === 'knock' || !!actor.person?.fairy))
    )
  }
}

// Use the unzoomed aperture so a close-up or a moving pawn never steers the navigation.
function roomCompass(host: HTMLElement, anchors?: ReadonlyMap<string, string>) {
  const frame = host.parentElement
  const room = host.closest('.yp-room')
  const panel = room?.parentElement
  const compass = panel?.querySelector<HTMLElement>(':scope > .yo-compass')
  if (!frame || !room || !panel || !compass || !anchors?.size) {
    return
  }
  const actions = new Set([...anchors.keys()].map((id) => `piece/${id}`))
  const director = room.getAttribute('data-room')?.startsWith('director-')
  const phone = director ? panel.querySelector<HTMLElement>('.yo-handset') : null
  let corner: HTMLElement | null = null
  return {
    observe(observer: ResizeObserver) {
      corner = panel.querySelector<HTMLElement>(':scope > :is(.yo-arrival, .yo-empty-room)')
      for (const control of [room, compass, corner, phone]) {
        if (control) {
          observer.observe(control)
        }
      }
    },
    resize(entries: ResizeObserverEntry[]) {
      if (
        !entries.some(({ target: t }) => t === room || t === compass || t === corner || t === phone)
      ) {
        return
      }
      const left = compass.offsetLeft
      const width = compass.offsetWidth
      const bottom = compass.offsetTop + compass.offsetHeight
      const pieces = [...host.querySelectorAll<HTMLElement>('.yp-object')]
      const row = pieces.filter(
        (el) => frame.offsetTop + el.offsetTop < bottom + 3 && el.offsetWidth
      )
      row.sort((a, b) => a.offsetLeft - b.offsetLeft)
      let x = left
      const limit = left + width + (director ? 2 : 0)
      const blocked = row.some(
        (el) => actions.has(el.dataset.spot ?? '') && frame.offsetLeft + el.offsetLeft < limit
      )
      const side = director && blocked ? sideLane(panel, frame, compass, pieces) : ''
      if (blocked && !side) {
        for (const el of row) {
          const start = frame.offsetLeft + el.offsetLeft
          if (start >= x + width + 2) {
            break
          }
          x = Math.max(x, start + el.offsetWidth + 2)
        }
      }
      // Keep at least 40% for incoming mail, even before it mounts. Never squeeze a room action.
      const edge = x + width + 4
      const fits =
        edge <= panel.clientWidth * 0.6 && (!corner?.offsetWidth || edge <= corner.offsetLeft)
      const shift = x > left && fits ? `${x - left}px` : side
      if (compass.style.translate !== shift) {
        compass.style.translate = shift
      }
      placeHandset(phone, frame, pieces, anchors)
      placeMail(panel, frame, compass, row, x > left && fits ? edge : left + width + 4)
    },
    dispose() {
      phone?.style.removeProperty('margin-bottom')
      phone?.style.removeProperty('margin-right')
      compass.style.translate = ''
      panel.style.removeProperty('--yo-compass-edge')
      panel.style.removeProperty('--yo-mail-right')
      panel.removeAttribute('data-compact-mail')
    }
  }
}

export function animate(host: HTMLDivElement, room: Room) {
  const labels = pawnLabels(host, roomCompass(host, room.space?.anchors))
  const controller = new AbortController()
  let paint: (() => void) | undefined
  let refresh: (() => boolean)[] = []
  let timer = 0
  let last = 0
  let previous: Room['action']

  function frame() {
    if (controller.signal.aborted) {
      return
    }
    choreograph(room)
    // Retire the destination marker as soon as the player steps over it.
    // It is a DOM overlay, unlike the ring already behind the player's feet.
    const target = room.destination
    const [x, y] = room.boss.foot
    const height = spriteSize(room.boss)
    host.toggleAttribute(
      'data-over-target',
      !!target &&
        Math.abs(target[0] - x) < 3 + height / 6 &&
        target[1] <= y + 2 &&
        target[1] >= y - height
    )
    let dirty = false
    for (const write of refresh) {
      if (write()) {
        dirty = true
      }
    }
    if (dirty) {
      labels.move()
      paint?.()
    }
  }

  const sheets = actionSheets(controller.signal, frame)
  prepareFigures(controller.signal, frame)

  function tick(now: number) {
    if (controller.signal.aborted || document.hidden || room.paused || room.quiet) {
      timer = 0
      return
    }
    const fast =
      room.action || [...room.people.values()].some((a) => a.path.length || a.visitor === 'knock')
    if (!last || now - last >= (fast ? 31 : 72)) {
      previous = tickFrame(room, last ? (now - last) / 1000 : 0, previous)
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
    labels.sync(overlays)
    refresh = actors.map((actor, i) =>
      bind(host, room, actor, overlays[i], sprites[i], sheets, frame)
    )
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
      labels.dispose()
      controller.abort()
      cancelAnimationFrame(timer)
    }
  }
}
