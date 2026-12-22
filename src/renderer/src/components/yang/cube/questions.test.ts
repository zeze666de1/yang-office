import { expect, it } from 'vitest'
import type { BotGroup, BotGroupMessage, BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { formatAskAnswer } from '../../../../../shared/native-chat/input/questions/native-chat-ask-answer'
import { markedQuestions, questionCursor, scanQuestions, type QuestionCursor } from './questions'

const group: BotGroup = {
  id: 'a',
  name: '展架',
  hostId: 'local',
  revision: 1,
  createdAt: 1,
  folder: 'deck',
  folderWorkspaceId: 'deck-space',
  replyMode: { kind: 'mentions' },
  members: [{ botId: 'designer', sessionId: 'home' }],
  threads: [{ id: 't', createdAt: 2, members: [{ botId: 'designer', sessionId: 'seat' }] }]
}
function post(sequence: number, fields: Partial<BotGroupTurn> = {}): BotGroupMessage {
  return {
    groupId: 'a',
    threadId: 't',
    id: String(sequence),
    sequence,
    createdAt: sequence,
    author: { kind: 'owner' },
    text: '核对展架',
    turns: [
      {
        botId: 'designer',
        botName: '苏青',
        operationId: String(sequence),
        sessionId: 'seat',
        agent: 'codex',
        avatar: null,
        ...fields
      }
    ]
  }
}
const read = (records: BotGroupMessage[], cursor?: QuestionCursor) =>
  scanQuestions(group, 't', records, cursor, 10)

it('takes only explicit first-column markers and bounded adjacent choices outside examples', () => {
  const choices = markedQuestions(
    '在吗？\n> 【问你】引用\n~~~md\n【问你】示例\n~~~\n    【问你】代码\n【问你】留哪个？\n\n【选项】甲\n【选项】乙\n【选项】丙\n【选项】丁\n【选项】戊\n【选项】己\n【问你】尺寸多少？\n表格如下\n【选项】不属于上文'
  )
  expect(choices.map((item) => [item.question, item.options])).toEqual([
    ['留哪个？', ['甲', '乙', '丙', '丁', '戊']],
    ['尺寸多少？', []]
  ])
})

it('resumes only live operations in the original seat without storing prose or reviving dismissed posts', () => {
  const reply = '【问你】保留哪个封面？'
  const old = post(1, { reply })
  const active = post(2, { reply })
  const baseline = read([old, post(2)])
  expect(baseline.open).toEqual([])
  const now = read(
    [
      old,
      active,
      post(11, { reply, sessionId: 'home' }),
      post(12, { reply, revoked: true }),
      post(13, { reply, continuedBy: '14' }),
      post(14, { reply, error: '停' }),
      post(15, { answer: reply, reply }),
      { ...post(16, { reply }), groupId: 'other' },
      { ...post(17, { reply }), threadId: undefined },
      { ...post(18, { reply }), triggeredBy: { source: 'event' } }
    ],
    baseline.cursor
  )
  expect(now.open.map((item) => item.operationId)).toEqual(['2'])
  const restored = JSON.stringify(now.cursor)
  expect(restored).not.toContain('封面')
  expect(read([old, active], questionCursor(restored)).open).toHaveLength(1)
  expect(read([old, active], { ...now.cursor, admitted: [] }).open).toHaveLength(0)
  expect(read([post(2, { reply, revoked: true })], now.cursor).open).toHaveLength(0)
  expect(questionCursor('{"through":-1}')).toBeUndefined()
})

it('keeps the lead’s public follow-up only when linked to the owner’s original request', () => {
  const lead = post(10, { reply: '正在核对' })
  const relay: BotGroupMessage = {
    ...post(11, { mailbox: true, reply: '【问你】门口放哪版？' }),
    author: { kind: 'bot', id: 'designer', name: '苏青' },
    answeredBy: { id: 'helper', name: '小朱' },
    rootRequestId: '10',
    rootSequence: 10
  }
  expect(read([lead, relay]).open.map((q) => q.operationId)).toEqual(['11'])
  expect(read([relay]).open).toEqual([])
  expect(read([lead, { ...relay, requester: { id: 'helper', name: '小朱' } }]).open).toEqual([])
  expect(read([lead, { ...relay, rootSequence: 9 }]).open).toEqual([])
  expect(read([post(10, { revoked: true }), relay]).open).toEqual([])
})

it('keeps the lead listening after an internal progress note until the public reply arrives', () => {
  const answer = '【问你】内部进度'
  const waiting = read([post(10, { answer })])
  expect(waiting.open).toEqual([])
  const records = [post(10, { answer, reply: '【问你】明早在哪儿集合？' })]
  const settled = read(records, waiting.cursor)
  expect(settled.open.map((q) => q.question)).toEqual(['明早在哪儿集合？'])
  expect(read(records, { through: 10, unfinished: [], admitted: [] }).open).toEqual(settled.open)
  expect(read(records, { ...settled.cursor, admitted: [] }).open).toEqual([])
})

it('delivers the public question from the actual delegate, not its report to the lead', () => {
  const lead = post(10, { botId: 'lead', sessionId: 'lead-seat', botName: '总经理' })
  const delegated: BotGroupMessage = {
    ...post(11, { mailbox: true, answer: '【问你】内部进度' }),
    author: { kind: 'bot', id: 'designer', name: '苏青' },
    requester: { id: 'lead', name: '总经理' },
    rootRequestId: '10',
    rootSequence: 10
  }
  const [target] = delegated.turns
  const baseline = read([lead, delegated])
  expect(baseline.open).toEqual([])
  const posted = {
    ...delegated,
    turns: [
      { ...target, reply: '【问你】明早晨练，谁扮来宾？\n【选项】讲师兼演\n【选项】第三人扮演' }
    ]
  }
  const records = [lead, posted]
  const current = read(records, baseline.cursor)
  expect(current.open).toMatchObject([
    { botId: 'designer', question: '明早晨练，谁扮来宾？', sessionId: 'seat' }
  ])
  expect(read(records, { through: 11, unfinished: [], admitted: [] }).open).toEqual(current.open)
  expect(read(records, { ...current.cursor, admitted: [] }).open).toEqual([])
  expect(read([{ ...lead, turns: [{ ...lead.turns[0], revoked: true }] }, posted]).open).toEqual([])
  expect(read([posted]).open).toEqual([])
  expect(read([...records, { ...post(12), text: '@苏青 讲师兼演' }], current.cursor).open).toEqual(
    []
  )
  const text = formatAskAnswer(
    {
      replyAsMessage: true,
      questions: [
        {
          question: '谁扮来宾？',
          multiSelect: false,
          options: [{ label: '讲师兼演' }, { label: '第三人扮演' }]
        }
      ]
    },
    [{ indices: [0] }]
  )
  const picked = { ...post(12), text: `@苏青 ${text}` }
  // The public reply may settle after the owner has used the phone.
  const waiting = read([lead, delegated, picked], baseline.cursor)
  const settled = read([...records, picked], waiting.cursor)
  expect(settled.open).toEqual([])
  const restored = questionCursor(JSON.stringify(settled.cursor))
  expect(read([...records, picked], restored).open).toEqual([])
})

it('matches a phone choice only to its unique question in the original thread and seat', () => {
  const first = post(10, { reply: '【问你】明早晨练，谁扮来宾？\n【选项】讲师兼演' })
  const other = post(11, { reply: '【问你】谁扮管家？\n【选项】讲师兼演' })
  const twin = post(11, { reply: '【问你】晚间场，谁扮来宾？\n【选项】讲师兼演' })
  const picked = { ...post(12), text: '@苏青 > 谁扮来宾？\n\n讲师兼演' }
  const next = post(13, { reply: first.turns[0].reply })
  const full = { ...picked, text: '@苏青 > 明早晨练，谁扮来宾？\n\n讲师兼演' }
  expect(read([first, twin, full]).open.map((q) => q.sequence)).toEqual([11])
  expect(read([first, other, picked, next]).open.map((q) => q.sequence)).toEqual([13, 11])
  expect(read([first, twin, picked]).open).toHaveLength(2)
  for (const miss of [
    { ...picked, threadId: undefined },
    { ...picked, groupId: 'other' },
    { ...post(12, { sessionId: 'home' }), text: picked.text },
    { ...post(12, { botId: 'other' }), text: picked.text },
    { ...post(12, { error: 'failed' }), text: picked.text },
    { ...picked, text: '@苏青 > 来宾？\n\n讲师兼演' },
    { ...picked, text: '@苏青 > 谁扮来宾？\n\n其他' }
  ]) {
    expect(read([first, miss]).open).toHaveLength(1)
  }
})

it('closes a uniquely addressed reply only, not a failed one or an ambiguous shared option', () => {
  const first = post(10, { reply: '【问你】门口颜色？\n【选项】蓝色' })
  const other = post(11, { reply: '【问你】大堂颜色？\n【选项】蓝色' })
  const pick = { ...post(12), text: '@苏青 蓝色' }
  const text =
    '> Replying to the earlier message from 苏青:\n> 【问你】门口颜色？\n> 【选项】蓝色\n\n@苏青 再深一点'
  expect(read([first, pick]).open).toEqual([])
  expect(read([first, other, pick]).open).toHaveLength(2)
  expect(read([first, other, { ...post(12), text }]).open.map((q) => q.question)).toEqual([
    '大堂颜色？'
  ])
  expect(read([first, { ...post(12, { error: 'failed' }), text }]).open).toHaveLength(1)
  expect(read([first, { ...post(12, { sessionId: 'home' }), text }]).open).toHaveLength(1)
  expect(read([first, { ...post(12), text: '帮我新开个稿' }]).open).toHaveLength(1)
})
