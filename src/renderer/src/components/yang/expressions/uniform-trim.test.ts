import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sheets } from '../scene/art'
import { portraitArt } from './index'
import { portraitSheet } from './materials'
import { trimUniform } from './uniform-trim'

vi.mock(import('./materials'), async (importOriginal) => ({
  ...(await importOriginal()),
  portraitSheet: vi.fn()
}))

const manager = { id: 'gm', avatar: 4, parts: { prop: 'design', hair: 'hair6' } }
const auditor = { id: 'qa', avatar: 2 }
const cloth = () => ({
  image: document.createElement('canvas'),
  rect: [0, 0, 115, 170] as const
})

describe('native uniform details on action cells', () => {
  const brush = {
    drawImage: vi.fn(),
    globalCompositeOperation: 'source-over',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    transform: vi.fn(),
    clip: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn()
  }
  beforeEach(() => {
    vi.stubGlobal('Path2D', class {})
    vi.stubGlobal('document', {
      createElement: (tag: string) => (tag === 'canvas' ? { getContext: () => brush } : { tag })
    })
    vi.mocked(portraitSheet).mockReturnValue(document.createElement('img'))
  })
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('keeps the original suit in cache when the manager tries and removes swatches', () => {
    for (const index of [0, 1, 8, 9, 10, 11]) {
      const input = Object.freeze(cloth())
      const result = trimUniform(manager, index, input)
      expect(result.image).not.toBe(input.image)
      expect(result.rect).toEqual(input.rect)
      expect(brush.globalCompositeOperation).toBe('source-atop')
      expect(portraitSheet).toHaveBeenLastCalledWith(
        expect.objectContaining({ url: sheets[0], rect: [418, 418, 418, 418] })
      )
      expect(trimUniform(manager, index, input)).toBe(result)
      for (const prop of [undefined, 'original', 'none', 'book']) {
        expect(trimUniform({ ...manager, parts: { prop } }, index, input)).toBe(input)
      }
    }
  })

  it('fits the native cape and clasp to seated, standing and seated handovers', () => {
    for (const [index, x, y] of [
      [6, 1096, 569],
      [12, 238, 513],
      [13, 628, 561]
    ]) {
      const input = cloth()
      expect(trimUniform(auditor, index, input)).not.toBe(input)
      expect(portraitSheet).toHaveBeenLastCalledWith(portraitArt('qa', 'listen'))
      expect(brush.arc).toHaveBeenCalledWith(x, y, 18, 0, Math.PI * 2)
      expect(trimUniform({ ...auditor, parts: { fabric: 'ink' } }, index, input)).toBe(input)
      expect(trimUniform({ ...auditor, parts: { coat: 'coat2' } }, index, input)).toBe(input)
    }
  })

  it('leaves other wearers, reading cells, custom colours and unavailable sheets alone', () => {
    const body = cloth()
    expect(trimUniform({ ...manager, avatar: 1 }, 8, body)).toBe(body)
    expect(trimUniform({ ...manager, maintenance: true }, 8, body)).toBe(body)
    expect(trimUniform(manager, 3, body)).toBe(body)
    expect(trimUniform(auditor, 7, body)).toBe(body)
    for (const change of [{ coat: 'coat4' }, { fabric: 'ink' }]) {
      const figure = { ...manager, parts: { ...manager.parts, ...change } }
      expect(trimUniform(figure, 8, body)).toBe(body)
    }
    vi.mocked(portraitSheet).mockReturnValue(undefined)
    expect(trimUniform(manager, 8, body)).toBe(body)
    expect(trimUniform(auditor, 12, body)).toBe(body)
    expect(brush.drawImage).not.toHaveBeenCalled()
  })
})
