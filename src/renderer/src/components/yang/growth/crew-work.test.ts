import { afterEach, expect, it, vi } from 'vitest'
import { previewDesk } from '../space/placement'
import { previewSpace } from '../space/layout'
import { emptySpace, spaceSchema } from '../space/schema'
import { recordOf, workOrder } from '../works/model'
import { crewWorkFor } from './crew-work'

vi.mock('../works/store', () => ({}))
vi.mock('../space/store', () => ({}))

afterEach(() => {
  vi.unstubAllGlobals()
})

it('links only the installed revision and the employee who actually contributed', () => {
  // Same open canvas as play/room.test.ts. Keep the actual placement, routes and seat checks.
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
  const room = { id: 'floor-a', key: 'common' }
  const plan = previewDesk(room, { orderId: 'wo' }, emptySpace(), 'trainee', 'seat')
  if (!plan.ok) {
    throw new Error(plan.error)
  }
  const space = spaceSchema.parse(JSON.parse(JSON.stringify(plan.space)))
  const seat = plan.chair.instanceId
  const posted = {
    groupId: 'engineering',
    threadId: 'work',
    postId: 'post',
    sequence: 1,
    botId: 'manager',
    sessionId: 'manager',
    operationId: 'manager',
    recipient: 'manager'
  }
  const receipts = [
    ['manager', 'approve'],
    ['design', 'deliver'],
    ['production', 'deliver'],
    ['engineering', 'build']
  ].map(([role, action], index) => ({
    role,
    action,
    botId: role,
    operationId: role,
    sessionId: role,
    revision: 1,
    sequence: index + 1,
    deliveryIds: role === 'production' ? ['kit'] : []
  }))
  const installation = {
    kind: 'desk',
    revision: 1,
    roomId: room.id,
    seatId: seat,
    instanceIds: [plan.desk.instanceId, seat],
    personId: 'trainee',
    sessionId: 'seat',
    deliveryId: 'kit',
    saved: space.revision,
    at: 2
  }
  const order = workOrder.parse({
    id: 'wo',
    description: '给第六位同事增座',
    target: { kind: 'seat', id: 'desk', label: '工位', botId: 'trainee' },
    source: { botId: 'requester', operationId: 'request' },
    intent: 'expand',
    status: 'complete',
    revision: 1,
    scope: 'part',
    attachments: [],
    history: [],
    createdAt: 1,
    updatedAt: 4,
    checked: { at: 3, note: '现场复试通过' },
    posted,
    receipts,
    installation
  })
  const who = 'production'
  const read = (item = order) => crewWorkFor([item], space, who)
  const [job] = read()
  expect(job).toMatchObject({
    actions: ['deliver'],
    deliveries: ['kit'],
    room: 'work',
    postId: 'post',
    historical: false
  })
  expect(job!.instances).toContainEqual({ roomId: room.id, instanceId: seat, personId: 'trainee' })
  for (const id of ['trainee', 'requester', 'visitor']) {
    expect(crewWorkFor([order], space, id)).toEqual([])
  }
  expect(read({ ...order, status: 'installed' })).toEqual([])
  expect(read({ ...order, checked: undefined })).toEqual([])
  expect(read({ ...order, posted: undefined })).toEqual([])
  expect(read({ ...order, revision: 2 })).toEqual([])
  expect(read({ ...order, receipts: order.receipts.slice(1) })).toEqual([])
  expect(read({ ...order, status: 'restored' })).toMatchObject([
    { historical: true, instances: [] }
  ])
  const later = { ...order, revision: 2, history: [recordOf(order)] }
  expect(read(later)).toMatchObject([{ historical: true, revision: 1, instances: [] }])
  const moved = structuredClone(space)
  const floor = moved.rooms.find((r) => r.id === room.id)!
  floor.id = 'floor-b'
  expect(crewWorkFor([order], moved, who)[0]!.instances[0]!.roomId).toBe('floor-b')
  const changed = previewSpace(
    { type: 'assign', room: floor, instanceId: seat, personId: 'other' },
    moved
  )
  if (!changed.ok) {
    throw new Error(changed.error)
  }
  expect(crewWorkFor([order], changed.space, who)[0]!.instances).toEqual([])
})
