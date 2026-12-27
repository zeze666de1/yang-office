import { expect, it } from 'vitest'
import type { RoomPlan } from '../space'
import { markText, readMark, sameRoomFrame } from './annotation'
import { deliverySource, deliveryTarget, pieceTarget, sameOriginal, sameTarget } from './targets'

const desk = { instanceId: 'a', kindId: 'desk', x: 33, y: 46 }
const room: RoomPlan = {
  id: 'design',
  key: 'design',
  wallStyleId: 'day',
  floorStyleId: 'oak',
  pieces: [desk, { ...desk, instanceId: 'b', x: 65 }]
}
const original = pieceTarget(room, desk, '书桌', 5)

it('reads a bounded studio annotation only at the beginning of the brief', () => {
  const selection = { x: 10, y: 25, width: 30, height: 40 }
  const line = markText(selection)
  expect(readMark(`${line}\n只改桌角`)).toEqual(selection)
  expect(readMark(`保留原样\n${line}`)).toBeUndefined()
  expect(readMark(`${line} 不采用`)).toBeUndefined()
  expect(readMark(markText({ ...selection, width: 0 }))).toBeUndefined()
  expect(readMark(markText({ ...selection, y: 61 }))).toBeUndefined()
  expect(readMark(markText({ ...selection, x: -1 }))).toBeUndefined()
  expect(readMark(markText({ ...selection, x: 70, y: 60 }))).toMatchObject({ x: 70, y: 60 })
})

it('never reprojects onto a namesake, a moved desk, a new revision or an unknown frame', () => {
  const other = pieceTarget(room, room.pieces[1], original.label, 5)
  const moved = { ...room, pieces: [{ ...desk, x: 35 }] }
  expect(sameOriginal(original, { ...original, version: '6' })).toBe(false)
  expect(sameOriginal(original, { ...original, kindId: 'stand' })).toBe(false)
  expect(sameOriginal(original, { ...original, label: '改名' })).toBe(true)
  expect(sameRoomFrame(original, { ...original, label: '改名' }, room, 5)).toBe(true)
  expect(sameRoomFrame(original, other, room, 5)).toBe(false)
  expect(sameRoomFrame(original, original, moved, 5)).toBe(false)
  expect(sameRoomFrame(original, original, { ...room, id: 'other' }, 5)).toBe(false)
  expect(sameRoomFrame(original, original, undefined, 5)).toBe(false)
  expect(sameRoomFrame(original, original, room, 6)).toBe(false)
  const delivery = { ...original, kind: 'delivery' as const }
  expect(sameRoomFrame(delivery, delivery, room, 5)).toBe(false)
})

it('keeps a saved selection bound to its edition, author and original topic', () => {
  const first = {
    id: 'v1',
    filename: '徽章.png',
    original: 'badge.png',
    operation: 'receipt',
    room: 'topic',
    person: 'a',
    author: '小叶',
    bytes: 80,
    recorded: 1,
    adopted: null
  }
  const second = { ...first, id: 'v2', person: 'b', author: '小南', recorded: 2 }
  const target = deliveryTarget(first)
  expect(deliverySource(target, [second, first]).artwork).toBe(first)
  expect(deliverySource(target, [second]).artwork).toBeUndefined()
  for (const changed of [{ version: 'v2' }, { botId: 'b' }, { projectId: 'elsewhere' }]) {
    expect(deliverySource({ ...target, ...changed }, [first])).toEqual({
      row: undefined,
      changed: true,
      artwork: undefined
    })
  }
})

it('keeps floor and wall versions separate from one another and from employee parts', () => {
  const floor = {
    kind: 'room' as const,
    id: room.id,
    roomId: room.id,
    roomKey: room.key,
    label: '地板',
    part: 'floor',
    version: 'oak'
  }
  expect(sameRoomFrame(floor, floor, room, 5)).toBe(true)
  expect(sameRoomFrame(floor, floor, { ...room, floorStyleId: 'tile' }, 5)).toBe(false)
  expect(sameRoomFrame(floor, { ...floor, part: 'wall' }, room, 5)).toBe(false)
  const hair = { kind: 'appearance' as const, id: 'a', botId: 'a', part: 'hair', label: '小叶' }
  expect(sameTarget(hair, { ...hair, id: 'b', botId: 'b' })).toBe(false)
  expect(sameTarget(hair, { ...hair, part: 'coat' })).toBe(false)
})
