import { expect, it } from 'vitest'
import { asEvent, bindings, previewAt, recordUnmount, targetKey } from './bindings'
import type { AssetPreview } from './types'

it('keeps a trial in the original room but follows the adopted piece through move and undo', () => {
  const desk = { roomId: 'design', instanceId: 'desk-7' }
  const moved = { ...desk, roomId: 'studio' }
  const trial: AssetPreview = {
    id: 'first',
    target: desk,
    ref: { packId: 'studio', partId: 'oak', version: '1' },
    origin: { originalId: 'desk', orderId: 'order-2', revision: 2 },
    previous: null
  }
  expect(previewAt(trial, moved)).toBeUndefined()
  const old = asEvent(trial, 'adopt', trial.ref)
  const update = {
    ...trial,
    id: 'revision',
    target: moved,
    ref: { ...trial.ref, version: '2' },
    previous: trial.ref
  }
  const next = asEvent(update, 'adopt', update.ref)
  const history = [old, next]
  const restored = bindings(structuredClone(history))
  expect(restored.get(targetKey(moved))?.map((event) => event.id)).toEqual(['first', 'revision'])
  expect(restored.has(targetKey({ ...moved, instanceId: 'desk-8' }))).toBe(false)
  expect(restored.has(targetKey({ botId: 'studio', part: 'desk-7' }))).toBe(false)
  const undo = asEvent(update, 'undo', old.ref)
  expect(bindings([...history, undo]).get(targetKey(moved))).toEqual([old])

  // Removing a non-current pack also removes it from the rollback stack after a restart.
  const unmounted = recordUnmount('["studio","1"]', history, restored, () => true)
  expect(unmounted.at(-1)?.result).toEqual({ packId: 'studio', partId: 'oak', version: '2' })
  const undone = asEvent(update, 'undo', null)
  expect(bindings([...unmounted, undone]).get(targetKey(moved))).toEqual([])
})
