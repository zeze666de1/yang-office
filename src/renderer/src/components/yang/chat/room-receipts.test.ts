import { expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { BotGroupTurn, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import {
  receiptLabel,
  missedHandoff,
  deliveryLinks,
  recordedPost,
  requestLine,
  roomProgress
} from './room-receipts'

it('keeps a rejected peer handoff distinct from its held card, a retry and later orders', () => {
  const post: BotGroupMessage = {
    id: 'original',
    groupId: 'room',
    sequence: 3,
    createdAt: 1,
    author: { kind: 'owner' },
    text: 'request',
    turns: []
  }
  const missed = {
    clientMessageId: 'peer',
    fence: 1,
    payloadFingerprint: 'peer',
    providerItemId: null,
    reason: null,
    submittedAt: 2,
    resolvedAt: 3,
    dispatchState: 'rejected',
    rejection: { kind: 'hostRestarted' },
    source: { kind: 'agent' },
    keptAsQueuedMessageId: 'held'
  } as const
  const session = {
    readCurrent: true,
    submissions: [missed],
    queuedMessages: { holds: (id: string) => id === 'held' }
  }
  expect(missedHandoff(session, [post])).toBe(true)
  expect(missedHandoff(session, [post], 3)).toBe(false)
  expect(missedHandoff(session, [post, { ...post, createdAt: 4 }])).toBe(false)
  expect(missedHandoff({ ...session, queuedMessages: { holds: () => false } }, [post])).toBe(false)
  const accepted = { ...missed, clientMessageId: 'retry', dispatchState: 'accepted' } as const
  expect(missedHandoff({ ...session, submissions: [missed, accepted] }, [post])).toBe(false)
})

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
  expect(receiptLabel({ ...turn, reply: null, outcome: 'cancellation' })).toBe('已中止')
  expect(
    receiptLabel({ ...turn, error: 'This group request or member is no longer active.' })
  ).toBe('投递失败')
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

it('keeps the original delivery when a colleague answers inside that turn, live and after restart', () => {
  const post: BotGroupMessage = {
    id: 'order',
    groupId: 'team',
    sequence: 1,
    createdAt: 1,
    author: { kind: 'owner' },
    text: '核对费用',
    turns: [{ ...turn, reply: '见费用单', outcome: 'success' }]
  }
  const mail: BotGroupTurn = { ...turn, operationId: 'wake', mailbox: true }
  const peer: BotGroupMessage = {
    ...post,
    id: 'read',
    rootRequestId: post.id,
    sequence: 2,
    author: { kind: 'bot', id: 'design', name: '设计' },
    answeredBy: { id: 'finance', name: '财务' },
    text: "设计 read 财务's reply",
    turns: [mail]
  }
  const live = {
    readCurrent: true,
    isWorking: false,
    submissions: [],
    queuedMessages: { holds: () => false },
    groupTurnItems: Object.assign(() => [], {
      stretch: (id: string) => ({
        items: [],
        ...(id === 'wake' ? { openerKeepsTurn: true as const } : {})
      })
    })
  }
  expect(requestLine(peer, mail)).toBe('设计已收到财务的回信')
  expect(receiptLabel(mail, live)).toBe('回信已并入原回合')
  expect(roomProgress([post, peer], new Map([[turn.sessionId, live]])).summary).toBe(
    '已回复 · 设计'
  )
  const saved = { ...mail, reply: null, openerKeepsTurn: true as const }
  expect(roomProgress([post, { ...peer, turns: [saved] }], new Map()).summary).toBe('已回复 · 设计')
  expect(receiptLabel({ ...saved, revoked: true })).toBe('已撤回')
  expect(receiptLabel({ ...saved, outcome: 'failure' })).toBe('执行失败')
  expect(receiptLabel({ ...mail, reply: null })).toBe('已结束，未见回复')
  expect(roomProgress([post, peer], new Map()).summary).toBe('暂未确认 · 设计')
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

it('recovers a completed reply from its own journal unless an explicit empty verdict is saved', () => {
  const items = [
    {
      itemId: 'ended',
      revision: 1,
      sequence: 1,
      observedAt: 1,
      body: { kind: 'turn', turnId: 'prior', state: 'completed', outcome: 'success' }
    },
    {
      itemId: 'original',
      revision: 1,
      sequence: 2,
      observedAt: 2,
      turnScope: { kind: 'turn', turnItemId: 'ended' },
      body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'Original' }] }
    }
  ] satisfies AgentJournalRenderItem[]
  const session = {
    readCurrent: true,
    isWorking: false,
    submissions: [],
    queuedMessages: { holds: () => false },
    groupTurnItems: () => items
  }
  expect(receiptLabel(turn, session)).toBe('已回复')
  expect(receiptLabel({ ...turn, reply: null }, session)).toBe('已结束，未见回复')
  expect(receiptLabel(turn, { ...session, readCurrent: false })).toBe('回执待核')
})
