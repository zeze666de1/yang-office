import { describe, expect, it, vi } from 'vitest'
import { thumbnailSource } from './mini-hair'

describe('miniature material lifetime', () => {
  it('shares an in-flight decode and only releases the idle sample', async () => {
    vi.useFakeTimers()
    try {
      const png = new Blob()
      const atlas = thumbnailSource((blob) => blob.arrayBuffer())
      const initial = atlas.prepare(png)
      expect(initial).toBeInstanceOf(Promise)
      expect(atlas.prepare(png)).toBe(initial)
      expect(atlas.current()).toBeUndefined()
      await initial
      const sample = atlas.current()
      expect(sample).toBeDefined()
      vi.advanceTimersByTime(20000)
      expect(atlas.prepare(png)).toBeUndefined()
      expect(atlas.current()).toBe(sample)
      vi.advanceTimersByTime(20000)
      expect(atlas.current()).toBe(sample)
      vi.advanceTimersByTime(31000)
      expect(atlas.current()).toBeUndefined()
      await atlas.prepare(png)
      expect(atlas.current()).toBeDefined()
      expect(atlas.current()).not.toBe(sample)
    } finally {
      vi.useRealTimers()
    }
  })

  it('settles all waiting draws and falls back without retrying on every frame', async () => {
    const atlas = thumbnailSource(() => Promise.reject(new Error('Decode unavailable')))
    const png = new Blob()
    const pending = atlas.prepare(png)
    expect(atlas.prepare(png)).toBe(pending)
    await expect(pending).resolves.toBeUndefined()
    expect(atlas.current()).toBeUndefined()
    expect(atlas.prepare(png)).toBeUndefined()
  })
})
