import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { departmentLooks } from '../growth/wardrobe'
import { drawOriginalStance } from './original-cast'
import { teamCuts } from './team-cuts'

// Keep the real castLayers -> motionFeatures -> replaceEye path. Only image
// loading and the final canvas commands are replaced in this node test.
vi.mock('./materials', () => ({
  portraitSheet: () => ({ sheet: 'original' }),
  hairLayer: (hair: number) => ({ image: { hair }, rect: [0, 0, 96, 96] })
}))

function surface() {
  const point = (...args: number[]) => {
    if (!args.every(Number.isFinite)) {
      throw new Error(`Invalid drawing coordinates: ${args.join(',')}`)
    }
  }
  const gradient = () => ({ addColorStop: vi.fn() })
  return {
    canvas: { width: 160, height: 160 },
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn(),
    transform: point,
    scale: vi.fn(point),
    translate: vi.fn(point),
    rect: point,
    roundRect: vi.fn(point),
    ellipse: vi.fn(point),
    moveTo: point,
    lineTo: point,
    quadraticCurveTo: point,
    bezierCurveTo: vi.fn(point),
    createRadialGradient: gradient,
    createLinearGradient: gradient,
    fillRect: point,
    clearRect: point
  }
}

function drawingContext() {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) {
    throw new Error('Missing motion test canvas')
  }
  return context
}

const poses = [
  ['stance', { motion: 'idle' }],
  ['step', { motion: 'walk', step: 1 }],
  ['stride', { motion: 'walk', step: 3 }],
  ['read', { motion: 'work', mood: 'work', beat: 0 }],
  ['inspect', { motion: 'work', mood: 'work', beat: 1 }]
] as const

describe('first edition eye anchors', () => {
  beforeEach(() => {
    vi.stubGlobal('Path2D', class {})
    vi.stubGlobal('document', { createElement: () => ({ getContext: surface }) })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps both rims and the temple inside each registered source crop', () => {
    const registered = departmentLooks.map((_, id) => id).filter((id) => teamCuts(id))
    expect(registered).toEqual(expect.arrayContaining([0, 1, 3, 4, 5, 6]))
    for (const id of registered) {
      const cuts = teamCuts(id)!
      for (const [key] of poses) {
        const { near, far, ear, size } = cuts[key]
        const tag = `${departmentLooks[id]}.${key}`
        expect(ear.x, tag).toBeGreaterThan(0)
        expect(ear.x, tag).toBeLessThan(near.x)
        expect(ear.y, tag).toBeGreaterThan(0)
        expect(ear.y, tag).toBeLessThan(size)
        expect(near.x, tag).toBeLessThan(far.x)
        for (const { x, y, rx, ry } of [near, far]) {
          expect(Math.min(rx, ry, x - rx, y - ry - 16), tag).toBeGreaterThan(0)
          expect(Math.max(x + rx, y + ry), tag).toBeLessThan(size)
        }
      }
    }
  })

  it('draws both directions with manual brows and lenses, including the separate audit rig', () => {
    for (const [avatar, id] of departmentLooks.entries()) {
      if (avatar !== 2 && !teamCuts(avatar)) {
        continue
      }
      for (const [key, pose] of poses) {
        for (const direction of [1, -1]) {
          const context = drawingContext()
          const ctx = vi.mocked(context)
          const parts = { visage: 'warm', glasses: 'round' }
          const result = drawOriginalStance(
            context,
            { id, avatar, role: avatar, parts },
            { ...pose, direction },
            () => undefined
          )
          expect(result, `${id}.${key}`).toBe(true)
          const mirror = (direction === -1) !== (avatar === 4 && key === 'stance')
          expect(ctx.scale.mock.calls[0][0] < 0).toBe(mirror)
          const rims = ctx.ellipse.mock.calls.slice(-2)
          const frame = teamCuts(avatar)?.[key]
          expect(rims).toHaveLength(2)
          if (frame) {
            expect(ctx.translate).toHaveBeenCalledWith(frame.near.x, frame.near.y)
            if (!frame.profile) {
              expect(ctx.translate).toHaveBeenCalledWith(frame.far.x, frame.far.y)
            }
            expect(rims.map((args) => args.slice(0, 4))).toEqual(
              [frame.near, frame.far].map(({ x, y, rx, ry }) => [x / 2, y / 2, rx / 2, ry / 2])
            )
          }
        }
      }
    }
  })

  it.each([
    [0, 201, 132, 244, 131],
    [1, 211, 152, 252, 156]
  ])('keeps the braid and both lenses fixed through a blink at beat %i', (beat, x, y, u, v) => {
    const parts = { hair: 'hair6', visage: 'warm', glasses: 'square' }
    const actor = { id: 'production', avatar: 3, role: 3, parts }
    const frames = [false, true].map((blink) => {
      const context = drawingContext()
      const ctx = vi.mocked(context)
      const drawn = drawOriginalStance(
        context,
        actor,
        { motion: 'work', mood: 'work', beat, blink },
        () => undefined
      )
      expect(drawn).toBe(true)
      expect(ctx.drawImage.mock.calls[0][0]).toEqual({ hair: 6 })
      expect(ctx.translate).toHaveBeenCalledWith(x, y)
      expect(ctx.translate).toHaveBeenCalledWith(u, v)
      const rims = ctx.roundRect.mock.calls.slice(-2)
      expect(rims.map(([a, b, w, h]) => [2 * a + w, 2 * b + h])).toEqual([
        [x, y],
        [u, v]
      ])
      return ctx
    })
    expect(frames[0].bezierCurveTo).toHaveBeenCalled()
    expect(frames[1].bezierCurveTo).not.toHaveBeenCalled()
    expect(frames[1].drawImage.mock.calls).toEqual(frames[0].drawImage.mock.calls)
  })
})
