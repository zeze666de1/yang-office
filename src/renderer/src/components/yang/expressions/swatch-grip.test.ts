import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { swatchGrip } from './swatch-grip'
import { material, portraitSheet } from './materials'
import { actionArt, portraitArt } from './index'
import type { Figure, Pose } from './rig'
import type { Art } from './hair-art'

vi.mock('./materials', () => ({ portraitSheet: vi.fn(), material: vi.fn() }))
const empty = () => undefined
const idle = { motion: 'idle' } as const
const badge = { motion: 'listen', close: true } as const

function surface() {
  return {
    canvas: { width: 160 },
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    rotate: vi.fn()
  }
}

describe('first edition colour cards', () => {
  let fan: Art
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: (tag: string) => (tag === 'canvas' ? { getContext: surface } : { tag })
    })
    fan = { image: document.createElement('canvas'), rect: [0, 0, 36, 30] }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([7, 8])('keeps the same crop and puts the hand in front of the fan on %i', (avatar) => {
    const image = document.createElement('img')
    vi.mocked(portraitSheet).mockReturnValue(image)
    vi.mocked(material).mockReturnValue(fan)
    const parts = Object.freeze({
      hair: 'hair6',
      glasses: avatar === 8 ? 'none' : 'square',
      prop: 'design'
    })
    const figure: Figure = { id: 'proof', role: avatar, avatar, parts }
    vi.stubGlobal('Path2D', class {})
    const poses: Pose[] = [
      idle,
      { ...idle, direction: -1 },
      badge,
      { motion: 'speak', close: true }
    ]
    for (const pose of poses) {
      const mood = pose.motion === 'speak' ? 'speak' : 'listen'
      const grip = swatchGrip(figure, pose, mood, empty)!
      expect(grip.base).toEqual({ ...figure, parts: { ...parts, prop: 'original' } })
      expect(figure.parts?.prop).toBe('design')
      const sheet =
        avatar === 8
          ? portraitArt('fin', 'happy')
          : pose.close
            ? portraitArt('eng', 'happy')
            : actionArt('eng', 2)
      expect(portraitSheet).toHaveBeenLastCalledWith(sheet)
      expect(material).toHaveBeenLastCalledWith('props', 15)
      const context = document.createElement('canvas').getContext('2d')
      if (!context) {
        throw new Error('Missing swatch test canvas')
      }
      grip.paint(context)
      const ctx = vi.mocked(context)
      expect(ctx.clearRect).toHaveBeenCalledOnce()
      expect(ctx.drawImage.mock.calls.map((call) => call[0])).toEqual([fan.image, image])
      expect(ctx.drawImage.mock.calls[1].slice(1, 5)).toEqual(sheet.rect)
      expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length)
      expect(ctx.scale.mock.calls.some(([x]) => x < 0)).toBe(pose.direction === -1)
    }
  })
  it('leaves the stock, imported and animated paths in charge outside the two fitted grips', () => {
    const figure: Figure = { id: 'proof', avatar: 8, role: 8, parts: { prop: 'design' } }
    for (const pose of [
      { motion: 'work' },
      { motion: 'give' },
      { motion: 'walk' },
      { motion: 'sit' },
      { ...idle, seated: true },
      { ...idle, carrying: true },
      { ...idle, exchange: 'release' },
      { ...badge, visit: 'give' }
    ] satisfies Pose[]) {
      expect(swatchGrip(figure, pose, 'listen', empty)).toBeUndefined()
    }
    for (const parts of [
      {},
      { prop: 'none' },
      { prop: 'mail' },
      { prop: 'design', coat: 'coat8' },
      { prop: 'design', fabric: 'ink' }
    ]) {
      expect(swatchGrip({ ...figure, parts }, idle, 'listen', empty)).toBeUndefined()
    }
    expect(swatchGrip({ ...figure, avatar: 4, role: 4 }, idle, 'listen', empty)).toBeUndefined()
    expect(
      swatchGrip(figure, idle, 'listen', (slot) => (slot === 'prop' ? fan : undefined))
    ).toBeUndefined()
    expect(
      swatchGrip(figure, badge, 'listen', (slot) => (slot === 'coat' ? fan : undefined))
    ).toBeUndefined()
    vi.mocked(portraitSheet).mockReturnValue(undefined)
    expect(swatchGrip(figure, idle, 'listen', empty)).toBeUndefined()
  })
})
