// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { pawnLabels } from './labels'

function scene(scale: number) {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const crown = document.createElement('span')
  const staff = document.createElement('div')
  const hit = document.createElement('button')
  const box = (x: number, y: number, w: number, h: number) =>
    new DOMRect(x * scale, y * scale, w * scale, h * scale)
  Object.defineProperty(host, 'offsetWidth', { value: 1800 })
  host.getBoundingClientRect = () => box(0, 0, 1800, 1200)
  owner.dataset.playPawn = 'player'
  owner.className = 'yp-player'
  crown.className = 'yp-crown'
  owner.append(crown)
  staff.dataset.playPawn = 'staff'
  hit.className = 'yp-hit'
  staff.append(hit)
  host.append(owner, staff)
  let x = 900
  owner.getBoundingClientRect = () => box(x - 110, 470, 220, 220)
  crown.getBoundingClientRect = () => box(x - 33, 419, 66, 66)
  staff.getBoundingClientRect = () => box(800, 310, 200, 200)
  const labels = pawnLabels(host)
  const sync = () => labels.sync(host.querySelectorAll<HTMLElement>('[data-play-pawn]'))
  sync()
  function move(left: number) {
    x = left
    owner.style.left = `${left}px`
    labels.move()
  }
  return { crown, staff, hit, labels, move, sync }
}

it.each([1, 0.75, 1.25])('hides only the crown across a desk at scale %s', (scale) => {
  const { crown, staff, hit, labels, move, sync } = scene(scale)
  try {
    move(900)
    expect(crown.style.visibility).toBe('hidden')
    expect(staff.style.cssText).toBe('')
    expect(hit.style.cssText).toBe('')
    move(1140)
    expect(crown.style.visibility).toBe('')
    move(900)
    expect(crown.style.visibility).toBe('hidden')
    staff.remove()
    sync()
    move(900)
    expect(crown.style.visibility).toBe('')
  } finally {
    labels.dispose()
  }
})
