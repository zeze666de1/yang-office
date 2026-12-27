import { afterEach, expect, it, vi } from 'vitest'
import { roomFor } from './layout'
import { deskPattern, previewDesk } from './placement'
import { emptySpace, spaceSchema } from './schema'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('round-trips a desk arrangement without the original appointment, tool or order', () => {
  // Same open canvas as play/room.test.ts. Exercise real seat, path and storage validation.
  vi.stubGlobal(
    'Path2D',
    class {
      moveTo = vi.fn()
      lineTo = vi.fn()
      closePath = vi.fn()
    }
  )
  const getContext = () => ({ isPointInPath: () => true, isPointInStroke: () => false })
  vi.stubGlobal('document', { createElement: () => ({ getContext }) })

  const source = { id: 'dept/source', key: 'design' }
  const target = { id: 'dept/target', key: 'common' }
  const space = emptySpace()
  const room = roomFor(source, space)
  const origin = { orderId: 'original', ownerId: 'artist', costId: 'original-cost' }
  room.pieces = [
    {
      instanceId: 'desk-a',
      kindId: 'desk',
      x: 52,
      y: 58,
      width: 16,
      height: 16,
      flipX: true,
      origin,
      tool: { itemId: 'private', personId: 'artist', projectId: 'project', station: 'gear' }
    },
    {
      instanceId: 'seat-a',
      parentId: 'desk-a',
      kindId: 'captain-chair',
      x: 50,
      y: 47,
      width: 8,
      height: 13,
      personId: 'artist',
      sessionId: 'private-session',
      origin
    }
  ]
  space.rooms.push(room)
  const persisted = spaceSchema.parse(JSON.parse(JSON.stringify(space)))
  const pattern = deskPattern(source, persisted, 'desk-a', 'seat-a')
  expect(pattern).toStrictEqual({
    desk: { kindId: 'desk', width: 16, height: 16, flipX: true },
    seat: { kindId: 'captain-chair', width: 8, height: 13, flipX: false },
    dx: -2,
    dy: -11
  })

  const order = { orderId: 'copy', ownerId: 'reader', costId: 'new-cost' }
  const trial = previewDesk(target, order, persisted, 'reader', 'new-session', pattern)
  if (!trial.ok) {
    throw new Error(trial.error)
  }
  const saved = spaceSchema.parse(JSON.parse(JSON.stringify(trial.space)))
  expect(roomFor(source, saved)).toEqual(room)
  expect(deskPattern(target, saved, trial.desk.instanceId, trial.chair.instanceId)).toEqual(pattern)
  expect(trial.desk.tool).toBeUndefined()
  expect(trial.chair).toMatchObject({ personId: 'reader', sessionId: 'new-session', origin: order })
})
