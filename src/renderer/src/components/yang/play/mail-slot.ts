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
