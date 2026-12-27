import { describe, expect, it } from 'vitest'
import { defaultFaceLookFor, faceMannerFor, faceStyleFor } from './face-styles'
import { frameKey, type Figure } from './rig'

describe('face manner mapping', () => {
  it('uses the existing temperament and duty fields', () => {
    expect(faceMannerFor('热心', 'ops', 'director')).toBe('cute')
    expect(faceMannerFor('慢热', 'gm', 'director')).toBe('boss')
    expect(faceMannerFor('手痒', 'works', 'engineer')).toBe('tomboy')
    expect(faceMannerFor('念旧搭子', 'service', 'staff')).toBe('gentle')
    expect(faceMannerFor('爱钻研', 'qa', 'reviewer')).toBe('sharp')
    expect(faceMannerFor('爱凑热闹', '人力资源', 'director')).toBe('gentle')
    expect(faceMannerFor('爱张罗', '质量与审计', 'director')).toBe('sharp')
  })

  it('keeps each manner distinct from the avatar fallback', () => {
    const styles = ['cute', 'boss', 'tomboy', 'gentle', 'sharp', 'plain'] as const
    expect(new Set(styles.map((manner) => faceStyleFor(0, manner).mannerKey)).size).toBe(6)
  })

  it('invalidates the frame when the manner changes', () => {
    const base: Figure = { id: 'face-test', avatar: 0, manner: 'cute' }
    const pose = { motion: 'idle' as const }
    expect(frameKey(base, pose)).not.toBe(frameKey({ ...base, manner: 'sharp' }, pose))
  })

  it('keeps a stable avatar variant inside one manner', () => {
    expect(faceStyleFor(5, 'gentle').face).not.toBe(faceStyleFor(2, 'sharp').face)
    expect(faceStyleFor(0, 'gentle').face).not.toBe(faceStyleFor(1, 'gentle').face)
  })

  it('provides visible defaults for HR and quality roles', () => {
    expect(defaultFaceLookFor(5, 'gentle')).toEqual({ hair: 5, dye: 'amber', glasses: 'round' })
    expect(defaultFaceLookFor(2, 'sharp')).toEqual({ hair: 10, dye: 'ink', glasses: 'square' })
    expect(defaultFaceLookFor(5, 'gentle')).not.toEqual(defaultFaceLookFor(2, 'sharp'))
  })
})
