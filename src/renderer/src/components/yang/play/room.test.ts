import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Room } from './room'
import type { PlayItem, PlayPerson, PlayRoomProps } from './types'

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }))

beforeEach(() => {
  // The node worker has no canvas. Use an open floor and keep the room's real grid and route logic.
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
  const data = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: { getItem: data.get.bind(data), setItem: data.set.bind(data) }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const artist: PlayPerson = {
  id: 'artist',
  department: '设计',
  name: '小叶',
  aside: '出去晒会儿太阳？'
}
const muted = () => false

function enter(initial: Partial<PlayRoomProps> = {}) {
  const props: PlayRoomProps = {
    roomKey: 'design',
    people: [],
    onPerson: vi.fn(),
    onAction: vi.fn(),
    onBubble: vi.fn(),
    onExit: vi.fn(),
    ...initial
  }
  const room = new Room(props)
  const update = (patch: Partial<PlayRoomProps>) => room.sync({ ...props, ...patch }, false, muted)
  update({})
  room.skip()
  return { room, props, update }
}

it('keeps the same person, chosen reply and close-up while the phone covers the room', () => {
  const { room, update } = enter({ people: [artist] })
  room.meet(artist.id, true)
  room.skip()
  room.respond()
  const { camera } = room.snapshot()
  expect(camera.zoom).toBeGreaterThan(1)
  update({ paused: true })
  room.tick(20)
  update({ paused: false, people: [{ ...artist, name: '新昵称' }] })
  expect(room.snapshot()).toMatchObject({
    camera,
    reply: true,
    chat: { person: { id: artist.id, name: '新昵称' } }
  })
})

it('never accepts a new request using a previous request from the same employee', () => {
  const sender = (id: string): PlayPerson => ({
    ...artist,
    bubble: '待答',
    handoff: { id, kind: 'request' }
  })
  const { room, props, update } = enter({ people: [sender('a')] })
  room.handleBubble(artist.id)
  update({ paused: true, people: [sender('b')] })
  update({ paused: false, people: [sender('b')] })
  room.skip()
  expect(props.onBubble).not.toHaveBeenCalled()
  room.handleBubble(artist.id)
  room.skip()
  expect(props.onBubble).toHaveBeenCalledExactlyOnceWith(artist.id)
})

it('reroutes a moved object and only opens it on arrival at the new spot', () => {
  const item: PlayItem = { id: 'draft', label: '排版稿', kind: 'file', stand: [23, 56] }
  const moved: PlayItem = { ...item, stand: [79, 63] }
  const { room, props, update } = enter({ items: [item] })
  room.use(item.id)
  room.tick(0.08)
  const foot = room.boss.foot
  update({ paused: true, items: [moved] })
  room.tick(10)
  room.skip()
  expect(room.boss.foot).toEqual(foot)
  update({ paused: false, items: [moved] })
  expect(props.onAction).not.toHaveBeenCalled()
  room.skip()
  expect(room.boss.foot).toEqual(room.floor.place([79, 63]))
  expect(props.onAction).toHaveBeenCalledExactlyOnceWith(item.id)
})

it('returns to an interrupted step without rounding it or saving rehearsal positions', () => {
  const { room } = enter()
  room.walk([23, 57])
  room.tick(0.13)
  const { foot, flipped } = room.boss
  expect(room.floor.place(foot)).not.toEqual(foot)
  room.remember()
  const rehearsal = enter({ rehearsal: true }).room
  rehearsal.walk([77, 66])
  rehearsal.skip()
  expect(enter().room.boss).toMatchObject({ foot, flipped })
})
