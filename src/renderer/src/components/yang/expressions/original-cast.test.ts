import { describe, expect, it, vi } from 'vitest'
import { featureChange, nativeFrames, features, wrists } from './cast-features'
import { drawOriginalHead, drawOriginalPortrait, drawOriginalStance } from './original-cast'
import { portraitSheet } from './materials'
import { castLayers } from './cast-layers'
import { actionArt, portraitArt } from './index'
import type { Look } from './catalogue'
import { teamCuts } from './team-cuts'

vi.mock('./materials', () => ({ portraitSheet: vi.fn(() => ({})) }))
vi.mock('./cast-layers', () => ({ castLayers: vi.fn() }))

type Brush = Partial<Omit<CanvasRenderingContext2D, 'canvas'>> & {
  canvas?: { width: number; height?: number }
}

function drawingContext(brush: Brush) {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => brush }) })
  const context = document.createElement('canvas').getContext('2d')
  if (!context) {
    throw new Error('Missing cast test canvas')
  }
  return context
}

describe('first edition actor layers', () => {
  it('distinguishes inked rims from a no-op removal, including the production goggles', () => {
    expect(features).toHaveLength(14)
    expect(wrists).toHaveLength(features.length)
    const inked = features.map((_, id) => id).filter((id) => featureChange(id, { glasses: 'none' }))
    expect(inked).toEqual([2, 6, 8, 10])
    expect(inked.map(nativeFrames)).toEqual(['round', 'round', 'round', 'square'])
    expect(featureChange(3, { glasses: 'none' })).toBe(false)
  })
  it('restores the untouched cell for original selections', () => {
    for (let id = 0; id < 14; id++) {
      expect(
        featureChange(id, {
          hair: 'original',
          glasses: 'original',
          skin: 'original',
          dye: 'original',
          visage: 'original'
        })
      ).toBe(false)
    }
  })
  it('keeps the same original head source for all manual choices', () => {
    vi.stubGlobal('Path2D', class {})
    try {
      const ctx = drawingContext({
        save: vi.fn(),
        scale: vi.fn(),
        translate: vi.fn(),
        clip: vi.fn(),
        restore: vi.fn()
      })
      const changes: Look[] = [
        { glasses: 'none' },
        { glasses: 'round' },
        { glasses: 'square' },
        { hair: 'hair7' },
        { skin: 'chestnut' },
        { dye: 'ocean' },
        { visage: 'keen' }
      ]
      for (const parts of changes) {
        const figure = { id: 'sample', avatar: 2, parts: Object.freeze(parts) }
        expect(drawOriginalHead(ctx, figure, { motion: 'give' }, () => undefined, 4)).toBe(true)
        expect(portraitSheet).toHaveBeenLastCalledWith(portraitArt('qa', 'listen'))
        const call = vi.mocked(castLayers).mock.calls.at(-1)!
        expect(call[1]).toBe(figure)
        expect(call[3]).toBe(2)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('edits the auditor in the native badge and standing crops until clothing or props change', () => {
    vi.stubGlobal('Path2D', class {})
    try {
      const ctx = drawingContext({
        canvas: { width: 256, height: 256 },
        save: vi.fn(),
        scale: vi.fn(),
        drawImage: vi.fn(),
        restore: vi.fn()
      })
      const actor = { id: 'audit', avatar: 2, role: 2 }
      const pose = { motion: 'idle' as const }
      const empty = () => undefined
      const layers = vi.mocked(castLayers)
      for (const parts of [
        { hair: 'hair6' },
        { dye: 'walnut' },
        { skin: 'chestnut' },
        { visage: 'warm' },
        { glasses: 'none' }
      ]) {
        const figure = { ...actor, parts: Object.freeze(parts) }
        expect(drawOriginalStance(ctx, figure, pose, empty)).toBe(true)
        const standing = layers.mock.calls.at(-1)!
        expect(standing[4].rect).toEqual([836, 0, 418, 418])
        expect(standing[10]?.standing).toBe(true)
        expect(standing[10]?.ink.rect).toEqual(portraitArt('qa', 'listen').rect)
        expect(drawOriginalPortrait(ctx, figure, 'listen', empty, pose)).toBe(true)
        const badge = layers.mock.calls.at(-1)!
        expect(badge[4].rect).toEqual(portraitArt('qa', 'listen').rect)
        expect(badge[10]?.standing).toBe(false)
        for (const [step, move] of [
          [1, 'step'],
          [3, 'stride']
        ] as const) {
          expect(drawOriginalStance(ctx, figure, { motion: 'walk', step }, empty)).toBe(true)
          const walking = layers.mock.calls.at(-1)!
          expect(walking[10]?.move).toBe(move)
          expect(walking[4].rect).toEqual([836, 0, 418, 418])
        }
        for (const beat of [0, 1] as const) {
          expect(drawOriginalStance(ctx, figure, { motion: 'work', beat }, empty)).toBe(true)
          const working = layers.mock.calls.at(-1)!
          expect(working[10]?.move).toBe(beat === 1 ? 'inspect' : 'read')
          expect(working[4].rect).toEqual(actionArt('qa', beat).rect)
        }
      }
      layers.mockClear()
      for (const change of [{ coat: 'coat5' }, { prop: 'mail' }, { prop: 'none' }]) {
        const figure = { ...actor, parts: { hair: 'hair6', ...change } }
        expect(drawOriginalStance(ctx, figure, pose, empty)).toBe(false)
        expect(drawOriginalStance(ctx, figure, { motion: 'walk' }, empty)).toBe(false)
        expect(drawOriginalStance(ctx, figure, { motion: 'work' }, empty)).toBe(false)
        expect(drawOriginalPortrait(ctx, figure, 'listen', empty, pose)).toBe(false)
      }
      expect(drawOriginalStance(ctx, actor, pose, empty)).toBe(true)
      expect(drawOriginalPortrait(ctx, actor, 'listen', empty, pose)).toBe(true)
      expect(layers).not.toHaveBeenCalled()
      expect(ctx.drawImage).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it.each([
    [0, 'ops'],
    [1, 'design'],
    [3, 'production'],
    [4, 'gm'],
    [5, 'hr'],
    [6, 'km'],
    [7, 'eng'],
    [8, 'fin']
  ] as const)('retains actor %i and the native props in every fitted crop', (avatar, key) => {
    vi.stubGlobal('Path2D', class {})
    try {
      const ctx = drawingContext({
        canvas: { width: 256, height: 256 },
        save: vi.fn(),
        scale: vi.fn(),
        translate: vi.fn(),
        drawImage: vi.fn(),
        restore: vi.fn()
      })
      const actor = { id: key, avatar, role: avatar }
      const empty = () => undefined
      const layers = vi.mocked(castLayers)
      const cuts = teamCuts(avatar)!
      for (const step of [cuts.step, cuts.stride]) {
        if (avatar === 5) {
          expect(step.hairKeep).toBeDefined()
          expect(step.hairKeep).not.toBe(step.keep)
        } else {
          expect(step.hairKeep).toBeUndefined()
        }
      }
      for (const change of [{ coat: 'coat8' }, { prop: 'design' }]) {
        const figure = { ...actor, parts: { hair: 'hair6', ...change } }
        for (const close of [false, true]) {
          const pose = { motion: 'listen' as const, close }
          expect(drawOriginalPortrait(ctx, figure, 'listen', empty, pose)).toBe(false)
          expect(drawOriginalHead(ctx, figure, pose, empty, 4)).toBe(true)
          const call = layers.mock.calls.at(-1)!
          expect(call[4].rect).toEqual(portraitArt(key, 'listen').rect)
          expect(call[10]?.headOnly).toBe(avatar !== 5 && close ? call[5] : undefined)
        }
      }
      for (const parts of [
        { hair: 'hair6' },
        { dye: 'ocean' },
        { skin: 'wheat' },
        { glasses: 'square' },
        { hair: 'hair3', glasses: 'none' },
        { visage: 'warm' }
      ]) {
        const figure = { ...actor, parts: Object.freeze(parts) }
        const listen = { motion: 'listen' as const, close: true }
        expect(drawOriginalPortrait(ctx, figure, 'listen', empty, listen)).toBe(true)
        const badge = layers.mock.calls.at(-1)!
        expect(badge[3]).toBe(avatar)
        expect(badge[4].rect).toEqual(portraitArt(key, 'listen').rect)
        expect(badge[10]?.standing).toBe(false)
        for (const [pose, cut] of [
          [{ motion: 'idle' }, cuts.stance],
          [{ motion: 'walk', step: 1 }, cuts.step],
          [{ motion: 'walk', step: 3, direction: -1 }, cuts.stride],
          [{ motion: 'work', beat: 0 }, cuts.read],
          [{ motion: 'work', beat: 1 }, cuts.inspect]
        ] as const) {
          expect(drawOriginalStance(ctx, figure, pose, empty)).toBe(true)
          const call = layers.mock.calls.at(-1)!
          expect(call[1]).toBe(figure)
          expect(call[3]).toBe(avatar)
          expect(call[10]?.move).toBe(cut)
          if (pose.motion === 'work') {
            expect(call[4].rect).toEqual(actionArt(key, pose.beat).rect)
          } else {
            const row = Math.floor(avatar / 3) * 418
            expect(call[4].rect).toEqual([(avatar % 3) * 418, row, 418, 418])
          }
        }
      }
      layers.mockClear()
      const pose = { motion: 'idle' as const }
      for (const parts of [{ coat: 'coat8' }, { prop: 'design' }, { prop: 'none' }]) {
        const figure = { ...actor, parts: { hair: 'hair6', ...parts } }
        expect(drawOriginalStance(ctx, figure, pose, empty)).toBe(false)
        expect(drawOriginalPortrait(ctx, figure, 'listen', empty, pose)).toBe(false)
      }
      expect(drawOriginalStance(ctx, actor, pose, empty)).toBe(true)
      expect(drawOriginalPortrait(ctx, actor, 'listen', empty, pose)).toBe(true)
      expect(layers).not.toHaveBeenCalled()
      expect(ctx.drawImage).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('keeps seating, different duties and extra equipment on the pose rig', ({
    onTestFinished
  }) => {
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    const ctx = drawingContext({
      canvas: { width: 128 },
      save: vi.fn(),
      drawImage: vi.fn(),
      restore: vi.fn()
    })
    const worker = { id: 'proof', avatar: 2, role: 2 }
    const pose = { motion: 'work' as const, beat: 1 }
    const empty = () => undefined
    expect(drawOriginalStance(ctx, worker, pose, empty)).toBe(true)
    expect(portraitSheet).toHaveBeenLastCalledWith(actionArt('qa', 1))
    expect(drawOriginalStance(ctx, worker, { ...pose, seated: true }, empty)).toBe(false)
    expect(drawOriginalStance(ctx, { ...worker, role: 4 }, pose, empty)).toBe(false)
    for (const parts of [{ prop: 'mail' }, { coat: 'coat5' }, { pin: 'star' }]) {
      expect(drawOriginalStance(ctx, { ...worker, parts }, pose, empty)).toBe(false)
    }
  })
})
