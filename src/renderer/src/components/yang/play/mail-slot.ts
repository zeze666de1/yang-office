export function placeMail(
  panel: HTMLElement,
  frame: HTMLElement,
  compass: HTMLElement,
  row: readonly HTMLElement[],
  left: number,
  retryCompact = false
): void {
  // Keep the widest gap until 40% fits, then prefer the rightmost one. Include wall
  // pieces without an action anchor. The same slot works if mail arrives later.
  const span = panel.clientWidth
  // Account for the button bottom and fractional pixels. Use one compact row
  // when the normal envelope would occupy more than a fifth of the room.
  const normalBottom = 62
  const compact = retryCompact || panel.clientHeight < 5 * normalBottom
  const director = frame.parentElement?.dataset.room?.startsWith('director-')
  // The default right inset is 0.8rem (12.8 CSS px), outside the text slot.
  const right = director && !compact ? span - 13 : span
  const last = director && !compact ? row.at(-1) : undefined
  let start = left
  const mailBottom = compact ? 32 : normalBottom
  let required = compact ? 120 : 144
  let inset: string | undefined
  let occupied = `${start}px`
  for (const el of [...row, null]) {
    if (el) {
      // Keep the outer wall button clear to its top edge, not just its centre.
      const depth =
        retryCompact || el === last ? 0 : Math.min(el.offsetHeight, compass.offsetHeight) / 2
      if (frame.offsetTop + el.offsetTop + depth > mailBottom) {
        continue
      }
    }
    const end = el ? frame.offsetLeft + el.offsetLeft - 4 : right
    if (end - start >= required) {
      required = Math.min(end - start, span * 0.4, 400)
      inset = el ? `${span - end}px` : ''
      occupied = `${start}px`
    }
    if (el) {
      start = Math.max(start, frame.offsetLeft + el.offsetLeft + el.offsetWidth + 4)
    }
  }
  // If the full envelope has no slot, the default right edge can cover the director's
  // picture frame. Try the existing short row once before falling back to that edge.
  if (director && !compact && inset === undefined) {
    return placeMail(panel, frame, compass, row, left, true)
  }
  panel.toggleAttribute('data-compact-mail', compact)
  inset ??= ''
  if (panel.style.getPropertyValue('--yo-mail-right') !== inset) {
    panel.style.setProperty('--yo-mail-right', inset)
  }
  if (panel.style.getPropertyValue('--yo-compass-edge') !== occupied) {
    panel.style.setProperty('--yo-compass-edge', occupied)
  }
}

/** Keep the project board and its offset pin together. Try the opposite aisle only
 * when the full controls will not fit on the left. Leave the phone and doors clear. */
export function sideLane(
  panel: HTMLElement,
  frame: HTMLElement,
  compass: HTMLElement,
  pieces: readonly HTMLElement[]
) {
  const width = compass.offsetWidth
  const height = compass.offsetHeight
  const left = compass.offsetLeft
  const top = compass.offsetTop
  // Leave the top third for mail and wall pieces, and the bottom for the map and door.
  const third = panel.clientHeight / 3
  const bottom = third * 2
  const row = pieces.filter((el) => el.offsetWidth).sort((a, b) => a.offsetTop - b.offsetTop)
  let space = 0
  let shift = ''
  const right = panel.querySelector<HTMLElement>('.yo-handset')?.offsetLeft ?? panel.clientWidth
  for (const x of [left, right - width - 4]) {
    let start = third
    for (const el of [...row, null]) {
      if (el) {
        const at = frame.offsetLeft + el.offsetLeft
        if (at > x + width + 2 || at + el.offsetWidth < x - 2) {
          continue
        }
      }
      const end = el ? frame.offsetTop + el.offsetTop : bottom
      const gap = Math.min(end, bottom) - start
      if (gap >= compass.clientHeight && gap > space) {
        space = gap
        shift = `${x - left}px ${Math.round(start + (gap - height) / 2) - top}px`
      }
      if (el) {
        start = Math.max(start, end + el.offsetHeight)
      }
    }
    if (space >= height + 4) {
      break
    }
  }
  return shift
}

type Zone = { x: number; y: number; w: number; h: number }

// Footplates normally go first. For a single wrapped aside, fit the taller
// scroll first, then place its owner's name in the remaining gap.
export function calloutOrder(labels: { el: HTMLElement; speech: boolean; owner: Zone }[]) {
  labels.sort((a, b) => Number(a.speech) - Number(b.speech))
  const paired =
    labels.length === 2 &&
    labels[0].owner === labels[1].owner &&
    getComputedStyle(labels[1].el).getPropertyValue('--yp-banter-first') === '1'
  if (paired) {
    labels.reverse()
  }
  return paired
}

export function calloutStops(host: HTMLElement, bounds: DOMRect, scale: number) {
  const stops: Zone[] = []
  let mail: Zone | undefined
  const panel = host.closest('.yp-room')?.parentElement
  const selector = '.yo-compass,.yo-push,.yo-handset,.yp-controls,.yp-envelope'
  for (const el of panel?.querySelectorAll<HTMLElement>(selector) ?? []) {
    // The envelope enters at half scale. Use its final box even on the first layout.
    if (el.classList.contains('yp-envelope') && el.offsetParent) {
      const r = el.offsetParent.getBoundingClientRect()
      stops.push({
        x: r.x - bounds.x + el.offsetLeft * scale - 1,
        y: r.y - bounds.y + el.offsetTop * scale - 1,
        w: el.offsetWidth * scale + 2,
        h: el.offsetHeight * scale + 2
      })
    } else {
      const r = el.getBoundingClientRect()
      if (r.width && r.height) {
        const zone = { x: r.x - bounds.x, y: r.y - bounds.y, w: r.width, h: r.height }
        stops.push(zone)
        // A piece centred under mail may still be reachable along its edges.
        if (el.classList.contains('yo-push')) {
          mail = zone
        }
      }
    }
  }
  return { stops, mail }
}

// Retain the original position unless the overlay covers it. Only accept a gap
// that keeps the existing interaction centres, other labels and faces clear.
export function slideCallout(
  { x, y, w, h }: Zone,
  offset: [number, number],
  owner: Zone,
  bounds: DOMRect,
  scale: number,
  used: Zone[],
  stops: Zone[],
  paired: boolean,
  sideInset = 2
): [number, number] {
  const a = x + offset[0] * scale
  const b = y + offset[1] * scale
  const touches = (r: Zone) => a < r.x + r.w && b < r.y + r.h && a + w > r.x && b + h > r.y
  if (!stops.some(touches) && !(paired && used.some(touches))) {
    return offset
  }
  const row = used.concat(stops).sort((l, r) => l.x - r.x)
  const low = Math.max(sideInset, owner.x - 2 * w)
  const high = Math.min(bounds.width - w - sideInset, owner.x + owner.w + w)
  const rows = new Set([y, b, 2, bounds.height - h - 2])
  for (const r of row) {
    rows.add(r.y - h - 1.5)
    rows.add(r.y + r.h + 1.5)
  }
  const edges = [...row, null]
  let best = Infinity
  let result = offset
  for (const v of rows) {
    if (
      v < 2 ||
      v + h > bounds.height - 2 ||
      v < owner.y - 3 * h - 4 ||
      v > owner.y + owner.h + 3 * h
    ) {
      continue
    }
    let left = low
    for (const r of edges) {
      if (r && (r.y + r.h + 1 <= v || r.y >= v + h + 1)) {
        continue
      }
      const right = r ? Math.min(high, r.x - w - 1.5) : high
      if (right >= left) {
        const u = Math.max(left, Math.min(right, x))
        const far =
          u < owner.x - 1.5 * w ||
          u > owner.x + owner.w + w / 2 ||
          v < owner.y - 2 * h - 4 ||
          v > owner.y + owner.h + 2 * h
        const cost = Math.hypot(u - x, v - y) + (far ? bounds.width + bounds.height : 0)
        if (cost < best) {
          best = cost
          result = [(u - x) / scale, (v - y) / scale]
        }
      }
      if (!r || r.x + r.w + 1.5 > high) {
        break
      }
      left = Math.max(left, r.x + r.w + 1.5)
    }
  }
  return result
}

function shelfClearance(
  handset: HTMLElement,
  frame: HTMLElement,
  shelf: HTMLElement,
  pieces: readonly HTMLElement[]
) {
  const left = handset.offsetLeft + (Number.parseInt(handset.style.marginRight, 10) || 0) - 2
  const top = frame.offsetTop + shelf.offsetTop
  const y = top + shelf.offsetHeight / 2
  // Measure from the resting position even after a previous resize moved the phone.
  const rest = handset.offsetTop + (Number.parseInt(handset.style.marginBottom, 10) || 0)
  const trigger = 36 + 8 // Floating workspace button and its gap above the phone.
  if (
    frame.offsetLeft + shelf.offsetLeft + shelf.offsetWidth / 2 < left ||
    y < rest - trigger - 2
  ) {
    return ''
  }

  // Leave the mail row and nearby objects clear. Keep the whole shelf if possible.
  let next = Math.max(64, top - handset.offsetHeight - 8)
  for (const el of pieces) {
    const at = frame.offsetTop + el.offsetTop + el.offsetHeight / 2
    if (at < top && frame.offsetLeft + el.offsetLeft + el.offsetWidth / 2 >= left) {
      next = Math.max(next, Math.ceil(at) + 8)
    }
  }
  return next + handset.offsetHeight <= y - 8 && next < rest ? `${rest - next}px` : ''
}

// A mirrored study can leave a narrow strip of floor between the stool and
// the planter. Stay in the bottom row so the phone never moves over the press.
function planterGap(phone: HTMLElement, frame: HTMLElement, pieces: readonly HTMLElement[]) {
  const x = phone.offsetLeft + (Number.parseInt(phone.style.marginRight, 10) || 0)
  const y = phone.offsetTop + (Number.parseInt(phone.style.marginBottom, 10) || 0)
  const w = phone.offsetWidth
  const h = phone.offsetHeight
  const plant = pieces.find((el) => {
    if (!el.dataset.plant) {
      return false
    }
    const u = frame.offsetLeft + el.offsetLeft + el.offsetWidth / 2
    const v = frame.offsetTop + el.offsetTop + el.offsetHeight / 2
    return u >= x && u < x + w && v >= y && v < y + h
  })
  if (!plant) {
    return ''
  }
  // Only incoming mail needs extra room for the badge and swing.
  const left = plant.offsetLeft - w - (phone.dataset.cube === 'idle' ? 4 : 13)
  const top = y - frame.offsetTop
  if (
    left < frame.offsetWidth * 0.6 ||
    pieces.some(
      (el) =>
        el.offsetLeft < plant.offsetLeft &&
        el.offsetLeft + el.offsetWidth > left - 4 &&
        el.offsetTop < top + h + 4 &&
        el.offsetTop + el.offsetHeight > top - 14
    )
  ) {
    return ''
  }
  return `${x - frame.offsetLeft - left}px`
}

export function placeHandset(
  phone: HTMLElement | null,
  frame: HTMLElement,
  pieces: readonly HTMLElement[],
  anchors: ReadonlyMap<string, string>
) {
  if (!phone) {
    return
  }
  // A zoomed renderer can be narrower than the main window's 600 DIP minimum.
  const shelf =
    window.innerWidth < 600 &&
    pieces.find((el) => {
      const id = el.dataset.spot
      return id?.startsWith('piece/') && anchors.get(id.slice(6)) === 'files'
    })
  const gap = shelf ? shelfClearance(phone, frame, shelf, pieces) : ''
  const right = gap ? '' : planterGap(phone, frame, pieces)
  if (phone.style.marginRight !== right) {
    phone.style.marginRight = right
  }
  if (phone.style.marginBottom !== gap) {
    phone.style.marginBottom = gap
  }
}
