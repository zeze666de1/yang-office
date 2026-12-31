import { beforeEach, expect, it, vi } from 'vitest'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { callBotRpc } from '@/lib/bot-hosts'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { BotGroupMessageSchema, BotGroupSchema } from '../../../../../shared/bots/bot-group-schema'
import { emptyDirectory } from '../../../../../shared/yang-company/directory'
import { verifiedDirectory } from '../company/directory-store'
import { workOrder } from './model'
import { needsOriginal, readOriginal } from './receipt-full'
import { worksForCompany } from './store'

vi.mock('@/lib/bot-group-catalog-snapshot', () => ({ readBotGroupsOnHost: vi.fn() }))
vi.mock('@/lib/bot-hosts', () => ({ callBotRpc: vi.fn() }))
vi.mock('../company/directory-store', () => ({ verifiedDirectory: vi.fn() }))
vi.mock('./store', () => ({ worksForCompany: vi.fn() }))

const prefix = '查验'.repeat(2000)
const answer = `${prefix}…`
const post = BotGroupMessageSchema.parse({
  id: 'request',
  groupId: 'g',
  threadId: 't',
  sequence: 26,
  rootRequestId: 'root',
  rootSequence: 24,
  author: { kind: 'bot', id: 'designer', name: '设计' },
  text: '请核查',
  createdAt: 1,
  turns: [
    {
      botId: 'staff',
      botName: '工务',
      sessionId: 'staff-seat',
      operationId: 'op',
      agent: 'codex',
      avatar: null,
      reply: answer,
      outcome: 'success'
    }
  ]
})
const turn = post.turns[0]
const row = { room: 't', post, turn, answer }
const group = BotGroupSchema.parse({
  id: 'g',
  name: '公司',
  hostId: 'local',
  revision: 1,
  folder: 'group',
  folderWorkspaceId: 'test',
  createdAt: 1,
  members: [{ botId: 'staff', sessionId: 'main-seat' }],
  threads: [{ id: 't', createdAt: 1, members: [turn] }],
  replyMode: { kind: 'mentions' }
})
const order = workOrder.parse({
  id: 'ticket',
  revision: 2,
  target: { kind: 'software', id: 'ui', label: '项目板' },
  scope: 'part',
  intent: 'repair',
  status: 'review',
  description: '核对',
  attachments: [],
  createdAt: 1,
  updatedAt: 2,
  history: [],
  posted: {
    groupId: 'g',
    threadId: 't',
    postId: 'root',
    sequence: 24,
    botId: 'manager',
    sessionId: 'manager-seat',
    operationId: 'manager-op'
  },
  receipts: [
    { ...turn, sequence: 26, revision: 2, role: 'engineering', action: 'review', deliveryIds: [] }
  ]
})
const source = { companyId: 'office', order, row }
const load = () => readOriginal(source, new AbortController().signal)
function items(text: string): AgentJournalRenderItem[] {
  const base = {
    revision: 1,
    observedAt: 1,
    turnScope: { kind: 'turn', turnItemId: 'root-item' }
  } as const
  return [
    {
      ...base,
      sequence: 1,
      itemId: 'root-item',
      body: {
        kind: 'turn',
        state: 'completed',
        turnId: 'provider-turn',
        userItemId: 'prompt',
        outcome: 'success'
      }
    },
    {
      ...base,
      sequence: 2,
      itemId: 'reply',
      body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text }] }
    }
  ]
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(readBotGroupsOnHost).mockReturnValue([group])
  vi.mocked(verifiedDirectory).mockReturnValue(emptyDirectory())
  vi.mocked(worksForCompany).mockReturnValue([order])
})

it('reads only the original operation and keeps the approval input unchanged', async () => {
  const full = `${prefix}请质审接手。`
  vi.mocked(callBotRpc).mockResolvedValue({ items: items(full) })
  expect(needsOriginal(answer, source)).toBe(true)
  expect(needsOriginal('完整短回复')).toBe(false)
  expect(await load()).toBe(full)
  expect(worksForCompany).toHaveBeenCalledWith('office')
  expect(callBotRpc).toHaveBeenCalledExactlyOnceWith(
    { hostId: 'local' },
    'bots.groups.turnRows',
    { groupId: 'g', threadId: 't', operationId: 'op' },
    { signal: expect.any(AbortSignal), abortableLocal: true }
  )
  expect(row.answer).toBe(answer)
  expect(order.receipts[0].action).toBe('review')
})

it('never joins a different version, seat, group, thread, operation or revoked reply', async () => {
  vi.mocked(worksForCompany).mockReturnValueOnce([{ ...order, revision: 3 }])
  expect(await load()).toBeUndefined()
  vi.mocked(worksForCompany).mockReturnValueOnce([{ ...order, id: 'other-ticket' }])
  expect(await load()).toBeUndefined()
  vi.mocked(worksForCompany).mockReturnValueOnce([
    { ...order, posted: { ...order.posted!, postId: 'other-post' } }
  ])
  expect(await load()).toBeUndefined()
  for (const other of [
    { ...row, room: 'g' },
    { ...row, post: { ...post, groupId: 'other' } },
    { ...row, post: { ...post, threadId: 'other' } },
    { ...row, turn: { ...turn, sessionId: 'new' } },
    { ...row, turn: { ...turn, botId: 'another' } },
    { ...row, turn: { ...turn, operationId: 'another' } },
    { ...row, turn: { ...turn, revoked: true as const } }
  ]) {
    expect(
      await readOriginal({ ...source, row: other }, new AbortController().signal)
    ).toBeUndefined()
  }
  expect(callBotRpc).not.toHaveBeenCalled()
})

it('discards a late result after losing the original company, receipt or member', async () => {
  const reply = { items: items(`${prefix}只读`) }
  vi.mocked(callBotRpc).mockResolvedValue(reply)
  const underway = load()
  vi.mocked(worksForCompany).mockReturnValueOnce([])
  expect(await underway).toBeUndefined()
  const second = load()
  vi.mocked(readBotGroupsOnHost).mockReturnValueOnce([{ ...group, threads: [] }])
  expect(await second).toBeUndefined()
  const abort = new AbortController()
  const third = readOriginal(source, abort.signal)
  abort.abort()
  expect(await third).toBeUndefined()
})

it('keeps the excerpt if rows are absent, unrelated, unfinished or shortened', async () => {
  const full = items(`${prefix}核完`)
  for (const batch of [
    [],
    items('另一条回复'),
    items(prefix),
    full.slice(1),
    [full[0], { ...full[1], shortened: true }]
  ]) {
    vi.mocked(callBotRpc).mockResolvedValueOnce({ items: batch })
    expect(await load()).toBeUndefined()
  }
})

it('reads beyond the stored 16k tail and keeps a distinct answer once', async () => {
  const tail = '核'.repeat(16_000)
  const full = `开头${tail}`
  const detached = { ...row, turn: { ...turn, reply: tail, answer: '另有答复' } }
  const target = { ...source, row: detached }
  expect(needsOriginal(tail, target)).toBe(true)
  vi.mocked(callBotRpc).mockResolvedValueOnce({ items: items(full) })
  expect(await readOriginal(target, new AbortController().signal)).toBe(`${full}\n\n另有答复`)
})

it('never calls a second operation to fill a clipped peer answer', async () => {
  const clipped = { ...row, turn: { ...turn, reply: '已核', answer: '答'.repeat(15_999) } }
  const target = { ...source, row: clipped }
  expect(needsOriginal('已核', target)).toBe(true)
  expect(await readOriginal(target, new AbortController().signal)).toBeUndefined()
  expect(callBotRpc).not.toHaveBeenCalled()
})
