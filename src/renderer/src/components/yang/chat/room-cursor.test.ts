// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { agentJournalSubmissionKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { botGroupRoomTimeline } from '../../../../../shared/bots/bot-group-room-order'
import { openedRoomPreview } from './room-receipts'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { answerOnce, reportPrompt, type OfficeRequest } from './inbox-store'
import { catchUpRoom, parseCursor } from './room-cursor'
import {
  forgetRoom,
  reportRoomWorker,
  roomLatestLine,
  signalRoom,
  summarizeRoom,
  useRoomSeatPreview,
  useRoomSignals
} from './room-signals'

const group: BotGroup = {
  id: 'group',
  hostId: 'local',
  revision: 1,
  folder: 'room',
  folderWorkspaceId: 'workspace',
  createdAt: 1,
  name: '项目',
  members: [],
  replyMode: { kind: 'mentions' }
}
const room = { groupId: group.id, threadId: 'topic', start: 10 }

it('shows readable delivery previews, retaining real file names and original Markdown', () => {
  const raw = '**预算够。** [领费用单](<F:/资料/总价_v2.md>) · `总价_v2.md`'
  const delivery = message(11, raw)
  const summary = summarizeRoom(group, room.threadId, [delivery])
  expect(summary.item.text).toBe('预算够。 领费用单 · 总价_v2.md')
  expect(delivery.turns[0].reply).toBe(raw)
  expect(summary.cursor).toBe(delivery.turns[0].operationId)
})

it('uses the image-aware preview for unread replies without changing the original', () => {
  const delivery = message(11, 'Viewed image\n\n**Board ready.**')
  const turn = delivery.turns[0]
  turn.replyPreview = '**Board ready.**'
  const latest = { authorName: turn.botName, at: 32, text: turn.replyPreview }
  const summary = summarizeRoom({ ...group, latest }, room.threadId, [delivery])
  expect(summary.item).toMatchObject({ text: 'Board ready.', at: latest.at })
  expect(summary.cursor).toBe(turn.operationId)
  expect(turn.reply).toBe('Viewed image\n\n**Board ready.**')

  const literal = { ...message(12), text: 'Viewed image', turns: [] }
  expect(summarizeRoom(group, room.threadId, [literal]).item.text).toBe(literal.text)
})

function oldListing() {
  const post = message(42, 'Viewed image\n\n**Ready**')
  const [turn] = post.turns
  const members = [{ botId: turn.botId, sessionId: turn.sessionId }]
  const latest = { authorName: turn.botName, at: 91, text: 'Viewed image **Ready**' }
  const bodies: AgentJournalRenderItem['body'][] = [
    { kind: 'turn', turnId: 't', state: 'completed', outcome: 'success', completedAt: 91 },
    {
      kind: 'message',
      role: 'assistant',
      blocks: [{ type: 'text', text: 'Viewed image', presentation: 'image-operation' }]
    },
    { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: '**Ready**' }] }
  ]
  const items: AgentJournalRenderItem[] = bodies.map((body, sequence) => ({
    body,
    itemId: sequence ? String(sequence) : 't',
    sequence,
    revision: 1,
    observedAt: 91,
    turnScope: { kind: 'turn', turnItemId: 't' }
  }))
  return { post, turn, members, latest, items }
}

it('recovers only the verified operation in an old sidebar without rewriting its reply', () => {
  const { post, turn, members, latest, items } = oldListing()
  const live = {
    readCurrent: true,
    groupTurnItems: (id: string) => (id === turn.operationId ? items : [])
  }
  const sessions = new Map([[turn.sessionId, live]])
  const read = (cursor = turn.operationId, at = 91, posts = [post]) =>
    openedRoomPreview(
      { ...group, members, latest: { ...latest, at } },
      room.threadId,
      cursor,
      posts,
      sessions
    )
  expect(read()).toBe('**Ready**')
  expect(read('')).toBeUndefined()
  expect(read('other')).toBeUndefined()
  expect(read(turn.operationId, 92)).toBeUndefined()
  expect(read(turn.operationId, 91, [post, message(43, turn.reply ?? '')])).toBeUndefined()
  expect(turn.reply).toBe('Viewed image\n\n**Ready**')
  turn.revoked = true
  expect(read()).toBeUndefined()
})

it('uses the observed seat before opening a room and drops its preview on replacement', () => {
  const { post, turn, members, latest, items } = oldListing()
  const main = { ...post, threadId: undefined }
  const g = { ...group, latest, members }
  const original = 'Viewed image Ready'
  const prompt: AgentJournalRenderItem = {
    ...items[0],
    itemId: agentJournalSubmissionKey(turn.operationId),
    body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'Check' }] }
  }
  const journal = { items: [prompt, ...items], submissions: [] }
  const view = renderHook(
    ({ current, rows }) => {
      useRoomSeatPreview(g.id, turn.botId, turn.sessionId, current, rows)
      return useRoomSignals()
    },
    { initialProps: { current: true, rows: journal } }
  )
  const read = (target = g) => roomLatestLine(target, view.result.current)
  try {
    act(() => signalRoom(g, undefined, [main]))
    expect(read()).toBe('Ready')
    expect(read({ ...g, members: [{ ...members[0], botId: 'other' }] })).toBe(original)
    expect(read({ ...g, latest: { ...latest, text: 'New' } })).toBe('New')
    const literal: AgentJournalRenderItem = {
      ...items[1],
      body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'Viewed image' }] }
    }
    view.rerender({
      current: true,
      rows: { ...journal, items: [prompt, items[0], literal, items[2]] }
    })
    expect(read()).toBe(original)
    view.rerender({ current: false, rows: journal })
    expect(read()).toBe(original)
    view.rerender({ current: true, rows: journal })
    expect(read()).toBe('Ready')
    act(() => signalRoom(g, undefined, [{ ...main, turns: [{ ...turn, revoked: true }] }]))
    expect(read()).toBe(original)
    expect(turn.reply).toBe('Viewed image\n\n**Ready**')
  } finally {
    view.unmount()
    forgetRoom(g.id)
  }
})

it('does not attach a newer preview to a separately published older reply', () => {
  const post = message(15, 'New')
  const [turn] = post.turns
  turn.replyPreview = 'New'
  const rows = botGroupRoomTimeline(
    [post],
    [
      {
        turn: { ...turn, reply: 'Original', replyPreview: undefined },
        order: { after: post.sequence, reply: 22 }
      }
    ]
  )
  const detached = rows.find((row) => row.detached)
  expect(detached?.turns[0].reply).toBe('Original')
  expect(detached?.turns[0].replyPreview).toBeUndefined()
})

it('counts only live workers, never a missing end marker left after reopening a project', () => {
  const old = message(11)
  const view = () => summarizeRoom(group, room.threadId, [old]).item
  expect(view().working).toEqual([])
  const done = reportRoomWorker(room.threadId, 'design', '新昵称')
  const peer = reportRoomWorker(room.threadId, 'ops', '新昵称')
  expect(view().workerIds).toEqual(['design', 'ops'])
  expect(summarizeRoom(group, undefined, []).item.workerIds).toEqual([])
  done()
  expect(view().workerIds).toEqual(['ops'])
  peer()
  expect(view().working).toEqual([])
})

function message(sequence: number, reply?: string): BotGroupMessage {
  return {
    groupId: group.id,
    threadId: room.threadId,
    id: String(sequence),
    sequence,
    createdAt: sequence,
    author: { kind: 'owner' },
    text: '文件',
    turns: [
      {
        botId: 'design',
        botName: '设计',
        sessionId: 'seat',
        avatar: null,
        agent: 'codex',
        operationId: `job-${sequence}`,
        reply
      }
    ]
  }
}

it('waits for the final group files after a progress note to a colleague and recovers a skipped delivery once', async () => {
  const task = message(12)
  task.turns[0].answer = '两份稿已写好，请同事复核'
  const deliveries: string[] = []
  const args = {
    ...room,
    read: async () => ({ group, messages: [task], hasEarlier: false }),
    collect: async (t: BotGroupMessage['turns'][number]) => {
      if (t.reply) {
        deliveries.push(t.reply)
      }
    }
  }
  const mid = await catchUpRoom({ ...args, cursor: null })
  expect(mid.cursor.unfinished).toEqual({ 'job-12': 12 })
  task.turns[0].reply = '[投屏页](./投屏页.md)'
  const received = await catchUpRoom({ ...args, cursor: mid.cursor })
  await catchUpRoom({ ...args, cursor: received.cursor })
  expect(deliveries).toEqual([task.turns[0].reply])
  const recovered = await catchUpRoom({ ...args, cursor: { through: 12, unfinished: {} } })
  await catchUpRoom({ ...args, cursor: recovered.cursor })
  expect(deliveries).toHaveLength(2)
})

it('resumes old unfinished turns across paging and ignores historical and previously collected answers', async () => {
  const collected: string[] = []
  const collect = async ({ operationId }: { operationId: string }) => {
    collected.push(operationId)
  }
  const first = await catchUpRoom({
    ...room,
    cursor: null,
    collect,
    read: async () => ({
      group,
      messages: [message(1, '历史答复'), message(2)],
      hasEarlier: false
    })
  })
  expect(collected).toEqual([])
  const cursor = parseCursor(JSON.stringify(first.cursor))
  expect(cursor).toEqual({ through: 2, unfinished: { 'job-2': 2 }, tracksReplies: true })
  const read = async (before?: number) => ({
    group,
    hasEarlier: before === undefined,
    messages:
      before === undefined
        ? [message(11, '新文件')]
        : [message(1, '历史答复'), message(2, '上次的文件')]
  })
  const next = await catchUpRoom({ ...room, cursor, collect, read })
  expect(next.cursor).toEqual({ through: 11, unfinished: {}, tracksReplies: true })
  await catchUpRoom({ ...room, cursor: next.cursor, collect, read })
  expect(collected).toEqual(['job-2', 'job-11'])
})

it('keeps failed copies retryable and rejects a different topic even in the same group', async () => {
  const m = message(12, '文件')
  const read = async () => ({ group, messages: [m], hasEarlier: false })
  const error = await catchUpRoom({
    ...room,
    cursor: null,
    read,
    collect: async () => {
      throw new Error('copier offline')
    }
  })
  expect(error.failed).toBe(1)
  expect(error.cursor.unfinished).toEqual({ 'job-12': 12 })
  const retry = { ...room, cursor: error.cursor, read, collect: async () => {} }
  await expect(catchUpRoom({ ...retry, threadId: 'other' })).rejects.toThrow('群话题不符')
  expect((await catchUpRoom(retry)).completed).toBe(1)
  m.turns[0].revoked = true
  expect((await catchUpRoom(retry)).completed).toBe(0)
})

it('locks one answer through confirmation, releases errors, and never answers a replacement request', async () => {
  const seat = 'seat'
  const a: OfficeRequest = {
    id: 'seat-item-v1',
    kind: 'question',
    sessionId: seat,
    name: '设计',
    botId: 'design'
  }
  const b = { ...a, id: 'seat-item-v2' }
  const sent: string[] = []
  const send = async () => sent.push('sent')
  reportPrompt(seat, a)
  await expect(answerOnce(a.id, async () => null)).rejects.toThrow('原会话未确认')
  await Promise.all([answerOnce(a.id, send), answerOnce(a.id, send)])
  await answerOnce(a.id, send)
  reportPrompt(seat, b)
  await answerOnce(a.id, send)
  expect(sent).toEqual(['sent'])
  await answerOnce(b.id, send)
  expect(sent).toEqual(['sent', 'sent'])
  reportPrompt(seat, null)
})
