import { expect, it } from 'vitest'
import type { BotGroupTurn, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { receiptLabel, deliveryLinks, recordedPost, roomProgress } from './room-receipts'

it('recovers only the original owner post, never matching identical text or a different thread', () => {
  const post: BotGroupMessage = {
    id: 'm',
    groupId: 'a',
    threadId: 'topic',
    sequence: 1,
    createdAt: 1,
    text: 'same',
    author: { kind: 'owner' },
    turns: []
  }
  const other: BotGroupMessage[] = [
    { ...post, id: 'other' },
    { ...post, threadId: undefined },
    { ...post, groupId: 'b' },
    { ...post, author: { kind: 'bot', id: 'b', name: 'b' } }
  ]
  expect(recordedPost(other, 'a', 'topic', 'm')).toBeUndefined()
  expect(recordedPost([...other, post], 'a', 'topic', 'm')).toBe(post)
})

const turn: BotGroupTurn = {
  operationId: 'job-1',
  botId: 'design',
  botName: '设计',
  avatar: null,
  sessionId: 'original-room-seat',
  agent: 'codex'
}

it('only treats the addressed live root turn as working, never a queued handover or another producer', () => {
  const post: BotGroupMessage = {
    id: 'request',
    groupId: 'team',
    sequence: 1,
    createdAt: 1,
    author: { kind: 'owner' },
    text: '> 旧要求\n\n@设计 核对两份讲稿',
    turns: [turn]
  }
  const running = {
    itemId: 'root',
    revision: 1,
    sequence: 2,
    observedAt: 2,
    body: { kind: 'turn', turnId: 'root', state: 'running' }
  } as const
  const pending = {
    clientMessageId: 'job-1',
    dispatchState: 'accepted',
    handoverRecorded: true
  } as const
  const session = {
    readCurrent: true,
    isWorking: true,
    groupTurnItems: () => [],
    queuedMessages: { holds: () => false },
    submissions: [pending]
  }
  const progress = (read: NonNullable<Parameters<typeof receiptLabel>[1]>) =>
    roomProgress([post], new Map([[turn.sessionId, read]]))
  expect(progress(session).running.size).toBe(0)
  expect(receiptLabel(turn, session)).toBe('已排队')
  const handed = { ...session, submissions: [{ ...pending, handedOverAt: 10 }] }
  expect(progress(handed).running.size).toBe(0)
  expect(
    progress({ ...handed, groupTurnItems: () => [{ ...running, agentId: 'child' }] }).running.size
  ).toBe(0)
  const active = { ...handed, groupTurnItems: () => [running] }
  expect(progress(active).running.get(turn.sessionId)).toEqual({
    operation: 'job-1',
    task: '核对两份讲稿'
  })
  expect(progress({ ...active, readCurrent: false }).running.size).toBe(0)
  expect(progress({ ...active, isWorking: false }).running.size).toBe(0)
  const waiting = { ...active, prompts: [{ itemId: 'question' }] }
  expect(progress(waiting).running.size).toBe(0)
  expect(receiptLabel(turn, waiting)).toBe('等你答复')
  expect(receiptLabel({ ...turn, reply: '已核对' }, active)).toBe('已回复')
  expect(receiptLabel({ ...turn, frozenItems: [running] }, active)).toBe('回执待核')
})

it('only counts persisted takeover as a follow-up and keeps rejection distinct from an answer', () => {
  expect(receiptLabel(turn)).toBe('回执待核')
  expect(receiptLabel({ ...turn, reply: null, continuedBy: 'follow-up' })).toBe(
    '后续消息已接入原回合'
  )
  expect(receiptLabel({ ...turn, reply: '已收到', outcome: 'failure' })).toBe('执行失败')
  expect(receiptLabel({ ...turn, reply: null, outcome: 'cancellation' })).toBe('已中止')
  expect(receiptLabel({ ...turn, reply: '已收到', revoked: true })).toBe('已撤回')
})

it('keeps authored Windows and relative answer links but excludes code, remote links and revoked replies', () => {
  const reply = [
    '[文档](<F:/交付/演示 1.md>) [网页](https://example.org/file.md)',
    '`[示例](./demo.md)` [重复](<F:/交付/演示 1.md>)',
    '![预览](./图.png) [无关](javascript:foo)'
  ].join('\n')
  expect(deliveryLinks({ reply, answer: '[原稿](./稿件.docx)' })).toEqual([
    { href: 'F:/交付/演示 1.md', path: 'F:/交付/演示 1.md' },
    { href: './图.png', path: './图.png' },
    { href: './稿件.docx', path: './稿件.docx' }
  ])
  expect(deliveryLinks({ reply, revoked: true })).toEqual([])
})
