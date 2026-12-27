import { describe, expect, it } from 'vitest'
import { projectRoomId } from './places'

describe('project room routing', () => {
  it('uses the physical site key generated for a bot group', () => {
    expect(projectRoomId('group-42')).toBe('site/group-42')
  })
})
