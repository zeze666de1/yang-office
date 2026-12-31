import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Room } from './room'
import { choreograph, tickFrame } from './blocking'
import { staffCaption } from './staff-caption'
import { spriteSize, type Actor } from './cast'
import { distance } from './floor'
import { staffSpeed } from './seat-travel'
import { liveLayout } from '../space/layout'
import { emptySpace } from '../space/schema'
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
  const renamed = { ...artist, name: '新昵称', trait: '爱张罗' }
  update({ paused: false, people: [renamed] })
  expect(room.snapshot().chat?.person?.trait).toBe(renamed.trait)
  update({ paused: false, people: [{ ...renamed, position: 'director' }] })
  expect(room.snapshot()).toMatchObject({
    camera,
    reply: true,
    chat: { person: { id: artist.id, position: 'director' } }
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

it('shows work without consuming the previous file or handing out its replacement', () => {
  const person: PlayPerson = {
    ...artist,
    status: 'working',
    bubble: '交件 · 清单.md',
    handoff: { kind: 'delivery', id: 'first' }
  }
  const { room, props, update } = enter({ people: [person] })
  const actor = room.people.get(person.id)!
  choreograph(room)
  expect(actor.gesture).toBeDefined()
  expect(staffCaption(person)).toMatchObject({
    text: '工作中',
    delivery: '清单.md',
    request: false
  })
  room.handleBubble(person.id)
  expect(room.action).toMatchObject({ kind: 'handoff', record: person.handoff })
  const next: PlayPerson = { ...person, status: 'done', handoff: { kind: 'delivery', id: 'next' } }
  update({ people: [next] })
  room.skip()
  expect(props.onBubble).not.toHaveBeenCalled()
  expect(staffCaption(next).text).toBe('清单.md')
  room.handleBubble(person.id)
  expect(room.action).toMatchObject({ kind: 'handoff', record: next.handoff })
  room.skip()
  expect(props.onBubble).toHaveBeenCalledExactlyOnceWith(person.id)
})

it('waits to walk a visitor out when the phone resolves the delivery', () => {
  const visitor: PlayPerson = {
    ...artist,
    visitor: true,
    bubble: '交件',
    handoff: { id: 'draft', kind: 'delivery' }
  }
  const { room, props, update } = enter({ roomKey: 'boss', people: [visitor] })
  room.handleBubble(visitor.id)
  room.skip()
  expect(props.onBubble).toHaveBeenCalledExactlyOnceWith(visitor.id)
  update({ paused: true, people: [] })
  const actor = room.people.get(visitor.id)!
  expect(actor.visitor).toBe('leave')
  expect(actor.person?.handoff).toBeUndefined()
  expect(actor.path.at(-1)).toEqual(room.floor.spawn)
  const foot = actor.foot
  room.tick(5)
  expect(actor.foot).toEqual(foot)
  update({ paused: false, people: [] })
  room.handleBubble(visitor.id)
  room.tick(0.1)
  expect(actor.foot).not.toEqual(foot)
  room.tick(10)
  expect(room.people.has(visitor.id)).toBe(false)
  expect(props.onBubble).toHaveBeenCalledTimes(1)
})

it('finishes leaving the sofa when the same guest is picked for a casual visit', () => {
  const request: PlayPerson = {
    ...artist,
    visitor: true,
    bubble: '待答',
    handoff: { kind: 'request', id: 'first' }
  }
  const space = liveLayout({ key: 'boss', id: 'boss' }, emptySpace())!
  const { room, props, update } = enter({ roomKey: 'boss', space, people: [request] })
  const guest = room.people.get(artist.id)!
  room.handleBubble(artist.id)
  room.skip()
  update({ paused: true, people: [] })
  expect(guest.visitPose).toBe('rise')
  update({ people: [] })
  room.tick(0.2)
  const idle = { ...artist, visitor: true }
  update({ people: [idle] })
  expect(room.people.get(artist.id)).toBe(guest)
  expect(guest.visitor).toBe('leave')
  room.tick(0.2)
  expect(guest.path.at(-1)).toEqual(room.floor.spawn)
  room.tick(10)
  expect(room.people.has(artist.id)).toBe(false)
  expect(props.onBubble).toHaveBeenCalledExactlyOnceWith(artist.id)
})

it('allows a new request from a departing visitor', () => {
  const { room, update } = enter({ roomKey: 'boss', people: [{ ...artist, visitor: true }] })
  update({ people: [] })
  expect(room.people.get(artist.id)?.visitor).toBe('leave')
  const handoff = { kind: 'request', id: 'next' } as const
  update({ people: [{ ...artist, visitor: true, bubble: '待答', handoff }] })
  expect(room.people.get(artist.id)?.person?.handoff).toEqual(handoff)
  expect(room.people.get(artist.id)?.visitor).toBe('knock')
})

it('reserves the live sofa once, hands over seated and goes back via its approach', () => {
  const visitor: PlayPerson = {
    ...artist,
    visitor: true,
    bubble: '交件',
    handoff: { id: 'draft', kind: 'delivery' }
  }
  const space = liveLayout({ key: 'boss', id: 'boss' }, emptySpace())!
  const sofa = space.plan.pieces.find((piece) => piece.kindId === 'sofa')!
  const { room, props, update } = enter({
    roomKey: 'boss',
    space,
    people: [visitor, { ...visitor, id: 'next' }]
  })
  const guest = room.people.get(visitor.id)!
  expect(guest.foot).toEqual([sofa.x, sofa.y])
  expect(guest.sofa?.id).toBe(sofa.instanceId)
  expect(room.people.get('next')?.sofa).toBeUndefined()
  choreograph(room)
  expect(guest.visitPose).toBe('sit')
  room.tick(1)
  choreograph(room)
  expect(guest.visitPose).toBe('ready')
  room.handleBubble(visitor.id)
  room.tick(10)
  choreograph(room)
  expect(guest.visitPose).toBe('give')
  expect(room.floor.inside(...room.boss.foot)).toBe(true)
  room.skip()
  update({ paused: true, people: [] })
  room.tick(10)
  expect(guest.visitPose).toBe('rise')
  update({ people: [] })
  room.tick(0.2)
  expect(guest.foot).toEqual([sofa.x, sofa.y])
  room.tick(0.2)
  expect(guest.visitPose).toBeUndefined()
  expect(guest.path.at(-1)).toEqual(room.floor.spawn)
  room.tick(10)
  expect(room.people.size).toBe(0)
  expect(props.onBubble).toHaveBeenCalledExactlyOnceWith(visitor.id)
})

it('walks at sparse frames without skipping the stop or carrying time into a new click', () => {
  const item: PlayItem = { id: 'draft', label: '排版稿', kind: 'file', stand: [10, 35] }
  const { room, props, update } = enter({ items: [item] })
  const start = room.boss.foot
  room.use(item.id)
  const first = tickFrame(room, 20, undefined)
  expect(distance(start, room.boss.foot)).toBeLessThanOrEqual(4.81)
  const foot = room.boss.foot
  update({ paused: true })
  tickFrame(room, 15, first)
  expect(room.boss.foot).toEqual(foot)
  update({ paused: false })
  tickFrame(room, 0, first)
  for (let n = 0; n < 4 && room.boss.path.length; n++) {
    tickFrame(room, 1, first)
  }
  expect(room.boss.foot).toEqual(room.floor.place([10, 35]))
  expect(props.onAction).not.toHaveBeenCalled()
  tickFrame(room, 1, first)
  tickFrame(room, 1, first)
  expect(props.onAction).toHaveBeenCalledExactlyOnceWith(item.id)
  room.walk(start)
  const back = room.boss.foot
  tickFrame(room, 1, first)
  expect(distance(back, room.boss.foot)).toBeLessThanOrEqual(4.81)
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

// Use the full five-chair common layout, collision grid and seat approaches.
// Test clocks are in simulation seconds. The paint loop caps a slow frame at 0.1 s.
function entryGroup(key: string, cold: boolean, quiet = false) {
  const id = `dept/${key}`
  const space = liveLayout({ key: 'common', id }, emptySpace())!
  const people: PlayPerson[] = space.seats.map(({ instanceId, visit, stand }, i) => ({
    id: `entry-${i}`,
    name: `同事${i}`,
    department: '会务',
    seatId: instanceId,
    visit,
    stand
  }))
  expect(people).toHaveLength(5)
  // The beforeEach map is in memory. No seat history is injected.
  if (cold) {
    window.localStorage.setItem(`yang.office.feet.v1.${id}`, JSON.stringify([44.4444, 56.6667, 1]))
  }
  const props: PlayRoomProps = {
    roomKey: 'common',
    roomId: id,
    positionId: id,
    space,
    people,
    onPerson: vi.fn(),
    onAction: vi.fn(),
    onBubble: vi.fn(),
    onExit: vi.fn()
  }
  const room = new Room(props)
  room.sync(props, quiet, muted)
  return { room, people, props }
}

// CSS .yp-hit insets are 4% 17% 1%. This is a conservative rectangle proxy,
// so label hit targets and actual pointer stacking are tested in the app.
function coversCentre(a: Actor, other: Actor) {
  const size = spriteSize(other)
  const dx = Math.abs(a.foot[0] - other.foot[0]) * 1.5
  const dy = Math.abs(a.foot[1] - other.foot[1] - (spriteSize(a) - size) * 0.485)
  return dx < size * 0.33 && dy < size * 0.475
}

it.each([
  { key: 'first', cold: false, dt: 0.1 },
  { key: 'cold', cold: true, dt: 0.1 },
  { key: 'back', cold: true, dt: 0.1 },
  { key: 'normal', cold: false, dt: 1 / 30 }
])('$key: moves immediately without a long shared body centre', ({ key, cold, dt }) => {
  const { room, people, props } = entryGroup(key, cold)
  if (key === 'back') {
    room.sync({ ...props, people: [artist] }, false, muted)
    room.sync(props, false, muted)
  }
  expect([...room.people.keys()]).toEqual(people.map((p) => p.id))
  const staff = people.map((p) => room.people.get(p.id)!)
  const runs = new Map<string, number>()
  let longest = 0
  for (const [i, a] of staff.entries()) {
    expect(a.path.at(-1)).toEqual(people[i]!.stand)
    expect(room.floor.inside(...a.foot)).toBe(true)
    expect(staff.some((b) => b !== a && coversCentre(a, b))).toBe(false)
  }
  for (let tick = 0; tick < Math.ceil(8 / dt) && staff.some((a) => a.path.length); tick++) {
    const before = staff.map((a) => a.foot)
    room.tick(dt)
    for (const [i, actor] of staff.entries()) {
      const moved = distance(before[i]!, actor.foot)
      if (tick === 0) {
        expect(moved).toBeGreaterThan(0)
      }
      expect(moved).toBeLessThanOrEqual(staffSpeed * dt + 0.001)
      for (const [j, other] of staff.entries()) {
        if (i === j) {
          continue
        }
        const pair = `${i}/${j}`
        const span = coversCentre(actor, other) ? (runs.get(pair) ?? 0) + dt : 0
        runs.set(pair, span)
        longest = Math.max(longest, span)
      }
    }
  }
  // Proposed regression budget: at most four capped ticks, not four wall-clock reads.
  expect(longest).toBeLessThanOrEqual(0.40001)
  for (const [i, actor] of staff.entries()) {
    expect(actor.path).toHaveLength(0)
    expect(actor.foot).toEqual(people[i]!.stand)
    expect(actor.person?.seatId).toBe(people[i]!.seatId)
  }
  expect(props.onPerson).not.toHaveBeenCalled()
  expect(props.onAction).not.toHaveBeenCalled()
})

it('keeps nearby colleagues moving and resolves the selected colleague once', () => {
  const { room, people, props } = entryGroup('selection', true)
  const chosen = people[1]!.id
  const other = room.people.get(people[0]!.id)!
  const start = other.foot
  room.meet(chosen)
  expect(room.target).toBe(chosen)
  room.tick(0.1)
  expect(other.foot).not.toEqual(start)
  for (let i = 0; i < 80; i++) {
    room.tick(0.1)
  }
  expect(props.onPerson).toHaveBeenCalledExactlyOnceWith(chosen)
  expect(props.onAction).not.toHaveBeenCalled()
})

it('leaves quiet seating, same-window restoration and existing people untouched', () => {
  const { room, props, people } = entryGroup('resume', false, true)
  for (const p of people) {
    expect(room.people.get(p.id)?.foot).toEqual(p.stand)
  }
  room.remember(true)
  const resumed = new Room(props)
  resumed.sync(props, false, muted)
  const kept = [...resumed.people.values()]
  resumed.sync({ ...props, people: people.toReversed() }, false, muted)
  for (const [i, p] of people.entries()) {
    expect(resumed.people.get(p.id)).toBe(kept[i])
    expect(kept[i]!.path).toHaveLength(0)
    expect(kept[i]!.foot).toEqual(p.stand)
  }
})
