import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BotGroupSchema } from '../../../../../shared/bots/bot-group-record-schema'
import { recordOf, workOrder } from '../works/model'
import { deskProject } from './desk-project'
import { previewDesk } from './placement'
import { emptySpace, spaceSchema } from './schema'
import { currentSpace } from './store'

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ activeOrcaProfileId: 'test' }) } }))
vi.mock('@/store/use-app-store-keys', () => ({}))
vi.mock('./store', () => ({ currentSpace: vi.fn() }))

beforeEach(() => {
  // Match the placement fixture in growth/crew-work.test.ts, including its open floor.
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
})
afterEach(() => {
  vi.unstubAllGlobals()
})

function fixture() {
  const room = { id: 'dept/events', key: 'common' }
  const person = 'trainee'
  const result = previewDesk(room, { orderId: 'wo', ownerId: person }, emptySpace(), person)
  if (!result.ok) {
    throw new Error(result.error)
  }
  const space = spaceSchema.parse(JSON.parse(JSON.stringify(result.space)))
  vi.mocked(currentSpace).mockReturnValue(space)
  const plan = space.rooms.find((row) => row.id === room.id)!
  const id = result.desk.instanceId
  const seat = plan.pieces.find((p) => p.instanceId === result.chair.instanceId)!
  const group = BotGroupSchema.parse({
    id: 'team',
    name: '例会',
    folder: 'team',
    folderWorkspaceId: 'team',
    hostId: 'local',
    revision: 1,
    createdAt: 1,
    members: [],
    replyMode: { kind: 'mentions' },
    threads: [
      { id: 'first', title: '晨练', createdAt: 1, members: [] },
      { id: 'other', title: '晨练', createdAt: 2, members: [] }
    ]
  })
  const posted = {
    groupId: group.id,
    threadId: 'first',
    postId: 'post',
    sequence: 1,
    botId: 'gm',
    sessionId: 'session',
    operationId: 'request',
    recipient: 'manager'
  }
  const order = workOrder.parse({
    id: 'wo',
    intent: 'expand',
    description: '给新同事添一桌一椅',
    scope: 'part',
    status: 'installed',
    revision: 1,
    target: { kind: 'seat', id: 'seat', roomId: room.id, botId: person, label: '桌椅' },
    createdAt: 1,
    updatedAt: 3,
    attachments: [],
    history: [],
    receipts: [],
    posted,
    installation: {
      kind: 'desk',
      revision: 1,
      roomId: room.id,
      personId: person,
      seatId: seat.instanceId,
      instanceIds: [id, seat.instanceId],
      at: 2,
      saved: space.revision
    }
  })
  vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify([order]) } })
  const company = { groupsLoaded: true, groups: [group] }
  const read = () => deskProject(plan, id, person, seat, company)
  return { read, order, group, company, plan, seat, id, person }
}

it('opens the commissioning topic after a cold read, not a later topic with the same name', () => {
  const { read, order } = fixture()
  expect(read()).toBe('first')
  order.history.push(recordOf(order))
  order.revision = 2
  order.installation = undefined
  order.status = 'draft'
  order.posted = { ...order.posted!, threadId: 'other' }
  expect(read()).toBe('first')
  order.history[0].status = 'restored'
  expect(read()).toBeUndefined()
})

it('supports the main group but never substitutes it for a removed topic or another group', () => {
  const { read, order, group, company } = fixture()
  group.threads = []
  expect(read()).toBeUndefined()
  order.posted!.threadId = undefined
  expect(read()).toBe('team')
  company.groupsLoaded = false
  expect(read()).toBeUndefined()
  company.groupsLoaded = true
  group.id = 'different'
  expect(read()).toBeUndefined()
})

it('keeps chairs, untracked desks, replaced seats and unrelated occupants out of the project route', () => {
  const { read, order, company, plan, seat, id, person } = fixture()
  expect(deskProject(plan, seat.instanceId, person, seat, company)).toBeUndefined()
  expect(deskProject(plan, id, 'other', seat, company)).toBeUndefined()
  expect(deskProject({ ...plan }, id, person, seat, company)).toBeUndefined()
  expect(deskProject(plan, id, person, { ...seat, origin: undefined }, company)).toBeUndefined()
  expect(
    deskProject(plan, id, person, { ...seat, instanceId: 'other-seat' }, company)
  ).toBeUndefined()
  order.target.botId = 'other'
  expect(read()).toBeUndefined()
  order.target.botId = person
  expect(read()).toBe('first')
  plan.pieces.find((p) => p.instanceId === id)!.origin = undefined
  expect(read()).toBeUndefined()
})

it('leaves the ordinary person interaction available if the local work ledger cannot be read', () => {
  const { read } = fixture()
  vi.stubGlobal('window', { localStorage: { getItem: () => '{bad data' } })
  expect(read()).toBeUndefined()
})
