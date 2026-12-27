import { expect, it, onTestFinished, vi } from 'vitest'
import { botGroupTurnChain } from '../../shared/bots/bot-group-turn-chain.test-fixture'
import type { BotGroup, BotGroupMessage } from '../../shared/bots/bot-group'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { readGroupContinuation } from './bot-group-continuation'
import { runtimeBotGroups } from './bot-group-runtime'

const { operationWindow, queue } = vi.hoisted(() => ({ operationWindow: vi.fn(), queue: vi.fn() }))
vi.mock('./bot-structured-host', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  requireStructuredHost: async () => ({
    journalReads: async () => ({ operationWindow, queue })
  })
}))

function room() {
  const sessionId = 'bot-group-member-a'
  const member = { sessionId, botId: 'a', stoppedThroughSequence: 0 }
  const group: BotGroup = {
    id: 'room',
    name: 'Release',
    hostId: 'local',
    folder: 'release',
    folderWorkspaceId: 'folder:release',
    revision: 1,
    createdAt: 1,
    members: [member],
    replyMode: { kind: 'all' }
  }
  const message: BotGroupMessage = {
    id: 'original',
    groupId: group.id,
    threadId: 'topic',
    author: { kind: 'owner' },
    text: 'request',
    sequence: 4,
    createdAt: 1,
    turns: [
      { sessionId, botId: 'a', botName: 'A', avatar: null, agent: 'codex', operationId: 'order' }
    ]
  }
  const db = new OrchestrationDb(':memory:')
  onTestFinished(() => db.close())
  const runtime = new OrcaRuntimeService(null)
  vi.spyOn(runtime, 'getOrchestrationDb').mockReturnValue(db)
  const groups = runtimeBotGroups(runtime)
  vi.spyOn(groups.store, 'room').mockImplementation((id, topic) =>
    id === group.id && topic === message.threadId ? group : { ...group, members: [] }
  )
  vi.spyOn(groups.store, 'operationMessage').mockImplementation((id) =>
    id === message.turns[0].operationId ? message : null
  )
  return { groups, message, member, sessionId }
}

it('attributes a host continuation only to the unstopped original room seat across the read', async () => {
  const { groups, message, member, sessionId } = room()
  const chain = botGroupTurnChain(['order', 'resume', 'end'])
  chain.submissions[1].origin = chain.submissions[2].origin = 'host'
  chain.items.push({
    itemId: 'answer',
    sequence: chain.items.length + 1,
    revision: 1,
    observedAt: 5,
    turnScope: { kind: 'turn', turnItemId: 'turn-2' },
    body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'received' }] }
  })
  const snapshot = { sessionId, ...chain }
  operationWindow.mockResolvedValue({ snapshot })
  const read = (post = message) => readGroupContinuation(groups, post, post.turns[0])
  expect(await read()).toMatchObject({
    operationId: 'order',
    resumedBy: 'end',
    reply: 'received'
  })
  expect(message.turns[0].reply).toBeUndefined()
  expect(await read({ ...message, threadId: 'other' })).toBeUndefined()
  snapshot.sessionId = 'bot-group-member-b'
  expect(await read()).toBeUndefined()
  snapshot.sessionId = sessionId
  chain.submissions[1].source = { kind: 'agent' }
  expect(await read()).toBeUndefined()
  delete chain.submissions[1].source
  const pending = read()
  member.stoppedThroughSequence = message.sequence
  expect(await pending).toBeUndefined()
})

it('keeps a returned direct start failure on its own unconsumed card without recording a reply', async () => {
  const { groups, message, sessionId } = room()
  const turn = message.turns[0]
  const rejection = { kind: 'startFailed' }
  const card = {
    state: 'returned',
    messageId: turn.operationId,
    returnedRejection: rejection,
    consumedAs: null
  }
  operationWindow.mockResolvedValue({
    snapshot: {
      sessionId,
      items: [],
      submissions: [{ clientMessageId: turn.operationId, dispatchState: 'rejected', rejection }]
    }
  })
  queue.mockResolvedValueOnce({ kind: 'get', card })
  const returned = await readGroupContinuation(groups, message, turn)
  expect(returned?.error).toBeTruthy()
  expect(returned?.reply).toBeUndefined()
  expect(returned?.outcome).toBeUndefined()
  expect(turn.error).toBeUndefined()
  queue.mockResolvedValueOnce({ kind: 'get', card: { ...card, consumedAs: 'new-send' } })
  expect(await readGroupContinuation(groups, message, turn)).toBeUndefined()
})
