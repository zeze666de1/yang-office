import { expect, it, vi } from 'vitest'
import { roomQuestionSeats } from '@/components/bots/bot-group-room-tools'
import {
  botGroupRoom,
  type BotGroup,
  type BotGroupMessage
} from '../../../../../shared/bots/bot-group'
import { postRoomAnswer, roomAnswerMessageId } from './room-post'

const { send, read } = vi.hoisted(() => ({ send: vi.fn(), read: vi.fn() }))
vi.mock('@/lib/bot-hosts', () => ({ callBotRpc: send }))
vi.mock('@/lib/bot-group-rpc', () => ({ callBotGroupRpc: read }))

const group: BotGroup = {
  id: 'group',
  name: '工作群',
  hostId: 'local',
  folder: 'room',
  folderWorkspaceId: 'workspace',
  revision: 1,
  createdAt: 1,
  members: [{ botId: 'design', sessionId: 'main' }],
  threads: [
    { id: 'topic', title: '讨论', createdAt: 1, members: [{ botId: 'design', sessionId: 'seat' }] }
  ],
  replyMode: { kind: 'bot', botId: 'design' }
}
const request: Parameters<typeof postRoomAnswer>[1] = {
  id: 'question',
  occurrenceIds: ['row-1:slot-0'],
  kind: 'question',
  name: '设计',
  groupId: group.id,
  botId: 'design',
  threadId: 'topic',
  sessionId: 'seat'
}
function saved(id: string): BotGroupMessage {
  return {
    id,
    author: { kind: 'owner' },
    groupId: group.id,
    threadId: 'topic',
    sequence: 1,
    createdAt: 1,
    text: '琥珀金',
    turns: [
      {
        operationId: 'task',
        botId: 'design',
        sessionId: 'seat',
        botName: '设计',
        avatar: null,
        agent: 'codex'
      }
    ]
  }
}

it('hides a retained question when the same employee has a different seat in the new topic', () => {
  const next = { id: 'review', createdAt: 2, members: [{ botId: 'design', sessionId: 'second' }] }
  const roster = { ...group, threads: [...(group.threads ?? []), next] }
  const topic = botGroupRoom(roster, 'topic')
  const review = botGroupRoom(roster, 'review')
  expect(roomQuestionSeats(topic, topic)).toEqual([{ botId: 'design', sessionId: 'seat' }])
  expect(roomQuestionSeats(topic, undefined)).toEqual([])
  expect(roomQuestionSeats(topic, review)).toEqual([])
  expect(roomQuestionSeats(review, review)).toEqual([{ botId: 'design', sessionId: 'second' }])
  expect(roomQuestionSeats(review, topic)).toEqual([])
  expect(roomQuestionSeats(topic, group)).toEqual([])
  expect(roomQuestionSeats(group, topic)).toEqual([])
  expect(roomQuestionSeats(group, group)).toEqual([{ botId: 'design', sessionId: 'main' }])
  const mixed = { ...topic, members: [...topic.members, ...group.members] }
  expect(roomQuestionSeats(mixed, topic)).toEqual([])
  expect(roomQuestionSeats(topic, mixed)).toEqual([])
})

it('independent views share one post per original occurrence, scoped to the room and seat', () => {
  const phone = roomAnswerMessageId(group, request)
  const workbench = { ...request, id: 'updated-form', occurrenceIds: [...request.occurrenceIds] }
  expect(roomAnswerMessageId({ ...group }, workbench)).toBe(phone)
  expect(roomAnswerMessageId(group, { ...workbench, threadId: undefined })).not.toBe(phone)
  expect(roomAnswerMessageId(group, { ...workbench, sessionId: 'new-seat' })).not.toBe(phone)
  const another = { ...request, occurrenceIds: ['row-1:slot-1'] }
  expect(roomAnswerMessageId(group, another)).not.toBe(phone)
})

it('a lost acknowledgement cannot turn a retry into a second answer, even outside the read window', async () => {
  const posts = new Map<string, BotGroupMessage>()
  let offline = true
  send.mockImplementation(async (_, _method, { messageId }: { messageId: string }) => {
    const message = posts.get(messageId) ?? saved(messageId)
    posts.set(messageId, message)
    if (offline) {
      throw new Error('offline')
    }
    return { message }
  })
  read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ messages: [] })
  await expect(postRoomAnswer(group, request, '琥珀金')).rejects.toThrow('offline')
  const [first] = posts.values()
  offline = false
  const retry = await postRoomAnswer(group, { ...request }, '琥珀金')
  expect(retry).toEqual(first)
  read.mockResolvedValue({ messages: [first] })
  await expect(postRoomAnswer(group, { ...request }, '紫色')).resolves.toBeNull()
  expect(posts.size).toBe(1)
  const next = await postRoomAnswer(
    group,
    { ...request, id: 'next', occurrenceIds: ['row-2:slot-0'] },
    '琥珀金'
  )
  expect(next?.id).not.toBe(first.id)
  expect(posts.size).toBe(2)
})
