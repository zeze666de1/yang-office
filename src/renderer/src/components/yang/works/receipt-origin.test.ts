import { describe, expect, it } from 'vitest'
import { BotGroupMessageSchema, BotGroupSchema } from '../../../../../shared/bots/bot-group-schema'
import { botGroupRoomTimeline } from '../../../../../shared/bots/bot-group-room-order'
import { emptyDirectory, projectOf } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { WorkAssignment, WorkReceipt } from './model'
import {
  canReadReceipt,
  earlierReceipt,
  originalFiles,
  receiptIndex,
  receiptRow,
  receiptTarget,
  repairReplyLabel
} from './receipt-origin'
import { projectAnswerMarkdown, receiptSummary } from './receipt-summary'

const posted: WorkAssignment = {
  groupId: 'g',
  threadId: 't',
  postId: 'owner-11',
  sequence: 11,
  botId: 'manager',
  sessionId: 'manager-t',
  operationId: 'approve'
}
const order = { posted, revision: 1 }
const answer = '已交件 [另一个名字.json](F:/team/a/夏宁工位.json)'
const post = BotGroupMessageSchema.parse({
  id: 'mail-14',
  groupId: 'g',
  threadId: 't',
  sequence: 14,
  rootRequestId: posted.postId,
  rootSequence: posted.sequence,
  author: { kind: 'bot', id: 'design', name: '设计' },
  text: '生产请接手',
  createdAt: 1,
  turns: [
    {
      botId: 'production',
      botName: '生产',
      sessionId: 'production-t',
      operationId: 'make',
      avatar: null,
      agent: 'codex',
      reply: answer,
      outcome: 'success'
    }
  ]
})
const turn = post.turns[0]
const row = { room: 't', post, turn, answer }
const receipt: WorkReceipt = {
  revision: 1,
  role: 'production',
  action: 'deliver',
  sequence: 14,
  botId: turn.botId,
  sessionId: turn.sessionId,
  operationId: turn.operationId,
  deliveryIds: ['edition-a']
}
const file: Delivery = {
  id: 'edition-a',
  room: 't',
  person: 'production',
  operation: 'make',
  author: '生产',
  original: 'F:/team/a/夏宁工位.json',
  filename: '夏宁工位.json',
  bytes: 196,
  recorded: 1,
  adopted: null
}
const key = receiptTarget(row)

describe('work receipt origin', () => {
  it('labels the repair decision without rejecting an approved trial', () => {
    const reply = { ...row, answer: '批准本版申请，限副本试用和只读核查，不批准施工。' }
    const r: WorkReceipt = { ...receipt, role: 'manager', action: 'decline' }
    const item = { r, reply, editions: [] }
    expect(repairReplyLabel(item, [])).toBe('本帖未批准修复')
    expect(repairReplyLabel({ ...item, r: { ...r, action: 'approve' } }, [])).toBeUndefined()
    expect(repairReplyLabel({ ...item, r: { ...r, action: 'review' } }, [])).toBe('已回复')
    expect(repairReplyLabel({ ...item, r: { ...r, role: 'engineering' } }, [])).toBeUndefined()
  })

  it('rejects archived groups, replaced seats and vanished topics', () => {
    const group = BotGroupSchema.parse({
      id: 'g',
      name: '本机组',
      hostId: 'local',
      revision: 1,
      folder: 'group',
      folderWorkspaceId: 'test',
      createdAt: 1,
      members: [{ botId: 'production', sessionId: 'production-main' }],
      threads: [{ id: 't', createdAt: 1, members: [turn] }],
      replyMode: { kind: 'mentions' }
    })
    const directory = emptyDirectory()
    expect(canReadReceipt(group, directory, key)).toBe(true)
    expect(canReadReceipt(group, directory, { ...key, sessionId: 'production-main' })).toBe(false)
    expect(canReadReceipt({ ...group, threads: [] }, directory, key)).toBe(false)
    const archived = { ...projectOf(directory, group), archivedAt: 123 }
    expect(canReadReceipt(group, { ...directory, projects: [archived] }, key)).toBe(false)
  })

  it('locates the member who answered, not the member requesting the handoff', () => {
    expect(receiptRow(order, receipt, [row])).toBe(row)
    expect(receiptIndex([post], key)).toBe(0)
    expect(receiptIndex([post], { ...key, botId: 'design' })).toBe(-1)
  })

  it('requires a unique live row of the same version, topic, seat and operation', () => {
    for (const edits of [
      { revision: undefined },
      { revision: 2 },
      { sequence: undefined },
      { sequence: 17 },
      { sessionId: undefined },
      { sessionId: 'replaced' },
      { botId: 'manager' },
      { operationId: 'another' }
    ]) {
      expect(receiptRow(order, { ...receipt, ...edits }, [row])).toBeUndefined()
    }
    expect(receiptRow(order, receipt, [row, row])).toBeUndefined()
    expect(receiptRow(order, receipt, [{ ...row, room: 'g' }])).toBeUndefined()
    expect(
      receiptRow(order, receipt, [{ ...row, turn: { ...turn, revoked: true } }])
    ).toBeUndefined()
  })

  it('uses the native detached reply placement, never the row it follows', () => {
    const other = { ...post, id: 'later', sequence: 17, turns: [] }
    const messages = botGroupRoomTimeline([post, other], [{ order: { after: 17, reply: 1 }, turn }])
    const index = receiptIndex(messages, key)
    expect(messages[index]?.id).toBe('reply:make')
    expect(
      receiptIndex(
        messages.filter((m) => m.id !== post.id),
        key
      )
    ).toBe(-1)
    expect(receiptIndex([...messages, post], key)).toBe(-1)
  })

  it('only offers the checked copy for an older post, not a conflicting or unknown source', () => {
    const next = { ...post, id: 'later', sequence: 18, turns: [] }
    expect(earlierReceipt([next], key)).toBe(true)
    expect(earlierReceipt([], key)).toBe(false)
    expect(earlierReceipt([next, post], key)).toBe(false)
    expect(earlierReceipt([{ ...next, groupId: 'other' }], key)).toBe(false)
    expect(earlierReceipt([{ ...next, threadId: 'other' }], key)).toBe(false)
    expect(earlierReceipt([{ ...next, sequence: 14 }], key)).toBe(false)
    expect(earlierReceipt([{ ...next, turns: [turn] }], key)).toBe(false)
    expect(earlierReceipt([{ ...next, turns: [{ ...turn, revoked: true }] }], key)).toBe(false)
  })

  it('will not land on a different topic, room, session, post, or a withdrawn turn', () => {
    for (const edits of [
      { threadId: undefined },
      { groupId: 'g2' },
      { id: 'similar' },
      { sequence: 17 },
      { sessionId: 'other' }
    ]) {
      expect(receiptIndex([post], { ...key, ...edits })).toBe(-1)
    }
    expect(receiptIndex([{ ...post, turns: [{ ...turn, revoked: true }] }], key)).toBe(-1)
  })

  it('ignores same-name files and a later reference to the exact same file', () => {
    const other = { ...file, id: 'edition-b', original: 'F:/team/b/夏宁工位.json' }
    expect(originalFiles(receipt, row, [other, file])).toEqual([file])
    expect(originalFiles(receipt, row, [file, other])).toEqual([file])
    expect(originalFiles(receipt, row, [file, file])).toEqual([])
    for (const edits of [{ person: 'manager' }, { operation: 'retell' }, { room: 'other' }]) {
      expect(originalFiles(receipt, row, [{ ...file, ...edits }])).toEqual([])
    }
  })

  it('keeps receipt wording, line breaks, and quoted examples separate from chat formatting', () => {
    const suffix = '（推理模型： example-1）'
    const approved = `**批准施工。**${suffix}`
    const original = [approved, '', `保留通道！ ${suffix}`, '', answer].join('\r\n')
    expect(receiptSummary(original)).toBe(
      '批准施工。\r\n\r\n保留通道！\r\n\r\n已交件 夏宁工位.json'
    )
    const literal = [`> ${approved}`, '', `\`${approved}\``, '', '```', approved, '```'].join('\n')
    expect(receiptSummary(literal)).toBe(literal)
    expect(projectAnswerMarkdown(original)).toBe(
      ['**批准施工。**', '', '保留通道！', '', answer].join('\r\n')
    )
    expect(projectAnswerMarkdown(literal)).toBe(literal)
    expect(projectAnswerMarkdown(approved, (footer) => footer === suffix)).toBe(approved)
    expect(projectAnswerMarkdown(approved, (footer) => footer.includes('批准'))).toBe(
      '**批准施工。**'
    )
    expect(
      projectAnswerMarkdown(
        approved,
        (footer, prose) => prose.endsWith('施工。') && footer === suffix
      )
    ).toBe(approved)
    const quoted = [`“${approved}”`, `${approved} 暂缓施工。`, `[${approved}](./guide.md)`].join(
      '\n\n'
    )
    expect(projectAnswerMarkdown(quoted)).toBe(quoted)
    expect(receiptSummary(`${approved}\r\n\n${approved}`)).toBe('批准施工。\r\n\n批准施工。')
    expect(receiptSummary(`说明${suffix}的含义。\n${approved}`)).toBe(
      `说明${suffix}的含义。\n批准施工。`
    )
  })

  it('hides terminal footers on list items and restores the matching original for find', () => {
    const suffix = ['（推理模型', 'sample-2）'].join('：')
    const lines = [
      '- 保留原单。',
      '- **等待清点。**',
      '',
      '1. 未确认！',
      '2. 核对？',
      '',
      '**未出库。**'
    ]
    const original = lines.map((line) => line && `${line}${suffix}`).join('\r\n')
    const clean = lines.join('\r\n')
    expect(projectAnswerMarkdown(original)).toBe(clean)
    expect(projectAnswerMarkdown(clean)).toBe(clean)
    expect(receiptSummary(original)).toBe(clean.replaceAll('**', ''))
    expect(
      projectAnswerMarkdown(original, (tag, prose) => tag === suffix && prose.endsWith('清点。'))
    ).toBe(clean.replace('清点。**', `清点。**${suffix}`))
    expect(projectAnswerMarkdown(original)).toBe(clean)
  })

  it('keeps literal examples and mixed line endings intact in a list', () => {
    const suffix = ['（推理模型', 'sample-2）'].join('：')
    const sample = `举例。${suffix}`
    const literal = [
      `- “${sample}”`,
      `- 说明${suffix}的含义。`,
      `- ${sample} 仍须复核。`,
      `- \`${sample}\``,
      `- [${sample}](./guide.md)`,
      `- > ${sample}`,
      '',
      `> - ${sample}`,
      '',
      '```',
      `- ${sample}`,
      '```'
    ].join('\n')
    const clean = `- 正文。  \r\n- 继续。\n\n${literal}`
    const raw = clean.replace('正文。', `正文。${suffix}`).replace('继续。', `继续。${suffix}`)
    expect(projectAnswerMarkdown(raw)).toBe(clean)
    expect(receiptSummary(raw)).toBe(clean)
  })

  it('shortens local Markdown for display only and keeps web links and code literal', () => {
    expect(receiptSummary(answer)).toBe('已交件 夏宁工位.json')
    expect(row.answer).toContain(file.original)
    const literal = `[说明](https://example.org/doc.md) \`${answer}\``
    expect(receiptSummary(literal)).toBe(literal)
    const mixed = `${answer}\n${literal}`
    expect(receiptSummary(mixed)).toBe(mixed)
  })
})
