import type { PlayPerson } from './types'
import type { Actor } from './cast'
import { calloutOrder, calloutStops, slideCallout } from './mail-slot'
import { labelOptions, nearestLabelOffset, overlap, type Box } from './label-placement'
import { badgeName, badgeNumbers } from '../company/badges'

function original(person: PlayPerson) {
  return (
    ('nativeName' in person && typeof person.nativeName === 'string' && person.nativeName.trim()) ||
    person.name
  )
}

export function pawnLabel(person: PlayPerson, actors: Actor[]) {
  const number =
    person.badgeNumber ??
    badgeNumbers(actors.flatMap((a) => (a.person ? [a.person] : []))).get(person.id)
  if (!number) {
    return { short: person.name, full: person.name }
  }
  const native = original(person)
  const full = native === person.name ? person.name : `${person.name}（${native}）`
  return { short: badgeName(person, number), full: `${full} · 同名第${number}位` }
}

type CompassLayout = {
  observe(observer: ResizeObserver): void
  resize(entries: ResizeObserverEntry[]): void
  dispose(): void
}

// The overlay lives above Pixi. Keep sprites, paths and seats fixed. A displayed
// delivery moves with its button so the visible file remains the click target.
export function pawnLabels(host: HTMLElement, compass?: CompassLayout) {
  const prior = new WeakMap<HTMLElement, [number, number]>()
  const wrapped = new WeakMap<HTMLElement, string>()
  const wrapKey = (el: HTMLElement) => `${host.offsetWidth}:${el.getAttribute('aria-label')}`
  const tags = new Set<HTMLElement>()
  let pawns: HTMLElement[] = []
  let nearby: HTMLElement | null = null
  let crown: HTMLElement | null = null
  let last = ''
  function arrange() {
    const bounds = host.getBoundingClientRect()
    const scale = bounds.width / host.offsetWidth
    if (!scale || !Number.isFinite(scale)) {
      return
    }
    function measure(el: HTMLElement): Box {
      // A narrower scroll is sticky for this delivery and room width, not for the next one.
      if (wrapped.has(el) && wrapped.get(el) !== wrapKey(el)) {
        el.style.maxWidth = ''
        wrapped.delete(el)
      }
      const rect = el.getBoundingClientRect()
      const [dx, dy] = prior.get(el) ?? [0, 0]
      return {
        x: rect.left - bounds.left - dx * scale,
        y: rect.top - bounds.top - dy * scale,
        w: rect.width,
        h: rect.height
      }
    }
    const used: Box[] = []
    const figures = pawns.map((node) => {
      const rect = node.getBoundingClientRect()
      const w = rect.width * 0.51
      const x = rect.left - bounds.left + (rect.width - w) / 2
      const y = rect.top - bounds.top
      used.push({ x, y: y - 1, w, h: rect.height * 0.85 })
      return { node, x, y, w, h: rect.height }
    })
    // The floating owner marker can cover the face across a desk. Keep its layout
    // box measurable while hidden, including the full swing of yp-hover.
    let hideCrown = false
    if (crown) {
      const box = measure(crown)
      const swing = box.h * 0.11
      const marker = { ...box, y: box.y - swing, h: box.h + 2 * swing }
      hideCrown = figures.some(
        ({ node }, i) => node.dataset.playPawn !== 'player' && overlap(used[i], marker) > 0
      )
      if (!hideCrown) {
        used.push(marker)
      }
    }
    const labels = figures.flatMap((owner) =>
      [...owner.node.querySelectorAll<HTMLElement>('.yp-name,.yp-speech,.yp-caption')]
        .map((el) => ({ el, owner, speech: !el.classList.contains('yp-name'), ...measure(el) }))
        .filter((label) => label.w && label.h)
    )
    const paired = calloutOrder(labels)
    // A badge can move above its owner onto a wall control when the desk is occupied.
    const { stops, mail } = calloutStops(host, bounds, scale)
    const board = labels.some(({ el }) => el.classList.contains('yp-letter'))
      ? host.querySelector<HTMLElement>('[data-project-board]')
      : null
    const fixtures: Box[] = []
    let boardBox: Box | undefined
    const centres: Box[] = []
    const reserved: Box[] = []
    const projectRoom = nearby?.closest('.yp-room[data-room="project"]')
    let artwork: HTMLElement | undefined
    let restore: HTMLElement | undefined
    for (const el of host.querySelectorAll<HTMLElement>('.yp-object')) {
      const { x, y, w, h } = measure(el)
      if (board) {
        const piece = { x, y, w, h }
        if (el === board) {
          boardBox = piece
        } else {
          fixtures.push(piece)
        }
      }
      if (el.dataset.item === 'art') {
        // Include the rotated border and the extension tab, even before hover.
        const pad = 2 * scale + w * 0.06
        const box = {
          x: x - pad,
          y: y - pad,
          w: w + 2 * pad + 7 * scale,
          h: h + 2 * pad + 5 * scale
        }
        if (used.some((r) => overlap(box, r))) {
          artwork = el
          labels.unshift({ el, owner: { node: el, ...box }, speech: true, ...box })
          continue
        }
        if (prior.has(el)) {
          restore = el
        }
      }
      const size = Math.min(8 * scale, w, h)
      const centre = { x: x + (w - size) / 2, y: y + (h - size) / 2, w: size, h: size }
      centres.push(centre)
      if (mail && overlap(centre, mail)) {
        stops.push({ x, y, w, h })
      }
      // A project board's edit button can land on a neighbouring cabinet or chair.
      if (nearby) {
        const inset = projectRoom || el.hasAttribute('data-item') ? 0 : 0.32
        reserved.push({
          x: x + w * inset,
          y: y + h * inset,
          w: w * (1 - 2 * inset),
          h: h * (1 - 2 * inset)
        })
      }
    }
    // The exit sits above the pawns. Reserve its caption even before hover so badges stay put.
    for (const el of host.querySelectorAll<HTMLElement>('.yp-door, .yp-door > span:not(.ga-art)')) {
      centres.push(measure(el))
    }
    used.push(...centres)
    const controls: Box[] = []
    if (nearby && !nearby.matches(':active')) {
      const { x, y, w, h } = measure(nearby)
      if (w && h) {
        const owner = { node: nearby, x: x + w / 4, y, w: w / 2, h }
        labels.push({ el: nearby, owner, speech: true, x, y, w, h })
      }
    }
    const isTip = (el: HTMLElement) => el.classList.contains('yp-file-tip')
    const hasTip = labels.some(({ el }) => isTip(el))
    if (nearby || tags.size || artwork || hasTip) {
      const scope = host.closest('.yang-office') ?? host.closest('.yp-room') ?? host
      const targets = [
        '.yp-hit,.yp-envelope,.yp-state',
        '.yp-controls,.yo-compass,.yo-page,.yo-push,.yo-handset'
      ]
      for (const el of scope.querySelectorAll(targets.join(','))) {
        const r = el.getBoundingClientRect()
        controls.push({ x: r.left - bounds.left, y: r.top - bounds.top, w: r.width, h: r.height })
      }
      for (const el of tags) {
        const node = el.parentElement
        if (!node) {
          continue
        }
        const owner = { node, ...measure(node) }
        labels.push({ el, owner, speech: true, ...measure(el) })
      }
    }
    if (restore) {
      restore.style.transform = ''
      prior.delete(restore)
    }
    if (crown) {
      const visibility = hideCrown ? 'hidden' : ''
      if (crown.style.visibility !== visibility) {
        crown.style.visibility = visibility
      }
    }
    // Place file hints last so they cannot displace their own buttons or other labels.
    if (hasTip) {
      labels.sort((a, b) => Number(isTip(a.el)) - Number(isTip(b.el)))
    }
    for (const { el, owner, x, y, w, h, speech } of labels) {
      if (el.classList.contains('yp-letter')) {
        const hint = el.nextElementSibling?.classList.contains('yp-file-tip')
        const band = { ...owner, y: owner.y - owner.h / 2, h: owner.h / 2 }
        el.toggleAttribute('data-board-note', !!(hint && boardBox && overlap(band, boardBox)))
      }
      const box = { x, y, w, h }
      const actors = el === artwork ? used.slice(0, pawns.length) : undefined
      const { above, foot, options } = labelOptions(box, owner, speech, centres, actors)
      if (el === nearby || tags.has(el)) {
        used.push(...controls)
        controls.length = 0
        for (const side of [-1, 1]) {
          for (const step of [1, 1.5]) {
            const u = x + side * (w + 4) * step
            options.push([u, y], [u, above], [u, foot + 4], [u, above - h - 4], [u, foot + h + 4])
          }
        }
      }
      let obstacles = used
      if (isTip(el) && boardBox) {
        obstacles = used.concat(controls, stops, boardBox, pawns.map(measure))
      } else if (el === nearby) {
        obstacles = used.concat(reserved)
      } else if (el === artwork) {
        obstacles = used.concat(controls)
      }
      let offset = nearestLabelOffset(box, options, bounds, scale, obstacles, pawns.length)
      if (isTip(el)) {
        const clear = slideCallout(box, offset, owner, bounds, scale, obstacles, fixtures, true)
        offset = slideCallout(box, clear, owner, bounds, scale, [], obstacles, false)
      } else if (!speech || el.classList.contains('yp-speech')) {
        offset = slideCallout(box, offset, owner, bounds, scale, used, stops, paired)
        // Keep the lower part of the project board usable too. If no free gap remains,
        // retain the original placement instead of covering another control or piece.
        if (
          boardBox &&
          el.classList.contains('yp-letter') &&
          !el.closest('[data-crowded="true"]') &&
          owner.node.dataset.document === 'delivery' &&
          el.querySelector('span:not(.ga-art)')?.getClientRects().length
        ) {
          const avoid = used.concat(stops, fixtures, pawns.map(measure))
          const target = [boardBox]
          const fit = (edge: number, area = box, start = offset) =>
            slideCallout(area, start, owner, bounds, scale, avoid, target, false, edge)
          const normal = fit(2)
          // Only the scroll’s one-pixel horizontal rim needs room at the stage edge.
          offset = normal === offset ? fit(scale) : normal
          // Still on the board? Let the existing two-line scroll fit beside the desk.
          // ResizeObserver measures the reflow and repeats the same collision checks.
          const at = { x: x + offset[0] * scale, y: y + offset[1] * scale, w, h }
          const lane = { ...boardBox, w: bounds.width * 0.24, h }
          const start: [number, number] = [0, 0]
          if (w > lane.w && overlap(at, boardBox) && fit(scale, lane, start) !== start) {
            wrapped.set(el, wrapKey(el))
            el.style.maxWidth = '24cqw'
          }
        }
      }
      const [dx, dy] = offset
      const placed = { x: x + dx * scale, y: y + dy * scale, w, h }
      used.push(placed)
      if (el === artwork) {
        centres.push(placed)
      }
      const old = prior.get(el)
      if (!old || Math.abs(dx - old[0]) > 0.25 || Math.abs(dy - old[1]) > 0.25) {
        el.style.transform = Math.abs(dx) + Math.abs(dy) < 0.25 ? '' : `translate(${dx}px,${dy}px)`
        prior.set(el, offset)
      }
    }
  }
  const resize = new ResizeObserver((entries) => {
    compass?.resize(entries)
    for (const { target, contentRect } of entries) {
      if (target instanceof HTMLElement && target.classList.contains('yp-tag')) {
        if (contentRect.width) {
          tags.add(target)
        } else {
          tags.delete(target)
        }
      }
    }
    arrange()
  })
  return {
    sync(nodes: NodeListOf<HTMLElement>) {
      pawns = [...nodes]
      crown = host.querySelector<HTMLElement>('.yp-player .yp-crown')
      resize.disconnect()
      tags.clear()
      resize.observe(host)
      compass?.observe(resize)
      host.querySelectorAll('.yp-tag').forEach((el) => resize.observe(el))
      nearby = host.querySelector<HTMLElement>('.ys-near')
      if (nearby) {
        resize.observe(nearby)
        host
          .closest('.yang-office')
          ?.querySelectorAll('.yo-compass,.yo-page,.yo-handset')
          .forEach((control) => resize.observe(control))
      }
      for (const node of pawns) {
        node.querySelectorAll('.yp-name,.yp-speech,.yp-caption').forEach((el) => resize.observe(el))
      }
      last = ''
    },
    move() {
      const key = pawns.map((el) => el.style.left + el.style.top).join('|')
      if (key !== last) {
        last = key
        arrange()
      }
    },
    dispose() {
      resize.disconnect()
      compass?.dispose()
      tags.clear()
    }
  }
}
