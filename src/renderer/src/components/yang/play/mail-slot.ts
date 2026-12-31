export function placeMail(
  panel: HTMLElement,
  frame: HTMLElement,
  compass: HTMLElement,
  row: readonly HTMLElement[],
  start: number
) {
  // Keep the widest gap until 40% fits, then prefer the rightmost one. Include wall
  // pieces without an action anchor. The same slot works if mail arrives later.
  const span = panel.clientWidth
  // Account for the button bottom and fractional pixels. Use one compact row
  // when the normal envelope would occupy more than a fifth of the room.
  const normalBottom = 62
  const compact = panel.clientHeight < 5 * normalBottom
  panel.toggleAttribute('data-compact-mail', compact)
  const mailBottom = compact ? 32 : normalBottom
  let required = compact ? 120 : 144
  let inset = ''
  let occupied = `${start}px`
  for (const el of [...row, null]) {
    if (el) {
      const depth = Math.min(el.offsetHeight, compass.offsetHeight) / 2
      if (frame.offsetTop + el.offsetTop + depth > mailBottom) {
        continue
      }
    }
    const end = el ? frame.offsetLeft + el.offsetLeft - 4 : span
    if (end - start >= required) {
      required = Math.min(end - start, span * 0.4, 400)
      inset = el ? `${span - end}px` : ''
      occupied = `${start}px`
    }
    if (el) {
      start = Math.max(start, frame.offsetLeft + el.offsetLeft + el.offsetWidth + 4)
    }
  }
  if (panel.style.getPropertyValue('--yo-mail-right') !== inset) {
    panel.style.setProperty('--yo-mail-right', inset)
  }
  if (panel.style.getPropertyValue('--yo-compass-edge') !== occupied) {
    panel.style.setProperty('--yo-compass-edge', occupied)
  }
}
