import { expect, it } from 'vitest'
import type { BotGroupMessage, BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { deliveryTarget } from '../studio/targets'
import { roomRows, trialRows } from '../workshop/history'
import { recordOf, type WorkOrder } from '../works/model'
import { reworkOperations } from './ledger-rework'

const source: Delivery = {
  id: 'first',
  room: 'topic',
  person: 'lead',
  operation: 'initial',
  author: '经办人',
  original: 'F:/example/讲师稿.md',
  filename: '讲师稿.md',
  bytes: 80,
  recorded: 1,
  adopted: null
}
const turn: BotGroupTurn = {
  botId: 'lead',
  botName: '经办人',
  sessionId: 'seat',
  operationId: 'revision',
  avatar: null,
  agent: 'codex'
}
const post: BotGroupMessage = {
  id: 'request',
  sequence: 7,
  groupId: 'project',
  threadId: 'topic',
  author: { kind: 'owner' },
  text: '@经办人 【工务单 task·1】 只改这里 · 讲师稿.md\n追加补练记录\n指定原件 · 仅改这份留版',
  createdAt: 3,
  turns: [turn]
}
const order: WorkOrder = {
  id: 'task',
  intent: 'make',
  target: { ...deliveryTarget(source), groupId: post.groupId, threadId: post.threadId },
  description: '追加补练记录',
  revision: 1,
  scope: 'part',
  status: 'making',
  createdAt: 2,
  updatedAt: 3,
  attachments: [],
  history: [],
  receipts: [],
  posted: {
    groupId: 'project',
    threadId: 'topic',
    postId: 'request',
    sequence: 7,
    recipient: 'producer',
    botId: 'lead',
    sessionId: 'seat',
    operationId: 'revision'
  }
}
const group = { id: 'project' }
const rows = (message: BotGroupMessage) => roomRows({ group, messages: [message] }, 'topic')

it('counts the original posted revision once across notices, deliveries and later drafts', () => {
  const reply = { order: { after: 7, reply: 1 }, turn }
  const activity = roomRows({ group, messages: [post], replies: [reply, reply] }, 'topic')
  const files = [source, { ...source, id: 'second', operation: 'revision' }]
  expect(activity).toHaveLength(1)
  expect([...reworkOperations(activity, [order], files)]).toEqual(['revision'])
  const draft: WorkOrder = {
    ...order,
    revision: 2,
    status: 'draft',
    posted: undefined,
    description: '下一版待确认',
    history: [recordOf(order)]
  }
  expect([...reworkOperations(activity, [draft], [source])]).toEqual(['revision'])
  expect(trialRows(activity)).toEqual([])
})

it('requires the assigned turn and the exact original in the same topic', () => {
  const activity = rows(post)
  for (const changed of [
    { id: 'same-name' },
    { room: 'other' },
    { person: 'other' },
    { operation: 'revision' }
  ]) {
    expect(reworkOperations(activity, [order], [{ ...source, ...changed }]).size).toBe(0)
  }
  for (const message of [
    { ...post, id: 'forward' },
    { ...post, sequence: 8 },
    { ...post, text: post.text.replace('task·1', 'task·2') },
    { ...post, text: '【工务单 task·1】' },
    { ...post, turns: [{ ...turn, sessionId: 'other' }] },
    { ...post, turns: [{ ...turn, operationId: 'other' }] },
    { ...post, turns: [{ ...turn, botId: 'other' }] }
  ]) {
    expect(reworkOperations(rows(message), [order], [source]).size).toBe(0)
  }
  expect(reworkOperations(activity, [{ ...order, posted: undefined }], [source]).size).toBe(0)
  expect(reworkOperations(activity, [{ ...order, description: ' ' }], [source]).size).toBe(0)
  const changed = { ...order, target: { ...order.target, version: 'other' } }
  expect(reworkOperations(activity, [changed], [source]).size).toBe(0)
  expect(reworkOperations(activity, [], [source, source]).size).toBe(0)
})

it('keeps explicit legacy rework and exploration separate', () => {
  const classify = (text: string) => reworkOperations(rows({ ...post, text }), [], []).size
  for (const text of [
    '请用绘图工具修改附图',
    'Edit the attached image with the image tool.',
    '修改后把配套版交回原话题',
    '请登记返修待办'
  ]) {
    expect(classify(text)).toBe(1)
  }
  expect(classify('不要请登记返修待办')).toBe(0)
  expect(classify('讲师稿.md 可以改一下吗？')).toBe(0)
  const trial = rows({ ...post, text: '【试用单 1234abcd】 试用技能「计时器」' })
  expect(trialRows(trial)).toHaveLength(1)
  expect(reworkOperations(trial, [], []).size).toBe(0)
})
