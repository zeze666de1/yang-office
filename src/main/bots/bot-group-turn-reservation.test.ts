import { expect, it, onTestFinished, vi } from 'vitest'
import { botGroupRoom, type BotGroup } from '../../shared/bots/bot-group'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { structuredMailSource } from '../runtime/orchestration/mailbox/structured-mail/structured-mail-sender-source'
import { makeTestBot } from './bot.test-fixture'
import { sendBotGroupAutomationRun } from './bot-group-automation-run'
import { reserveGroupMailTurn } from './bot-group-peer-requests'
import { runtimeBotGroups } from './bot-group-runtime'
import { reserveGroupTurns } from './bot-group-turn-reservation'

const bot = makeTestBot({ agent: 'codex', chatSessionId: 'home', chatAgent: 'gemini' })
const peer = makeTestBot({ id: 'peer', name: 'Peer' })
const seat = { botId: bot.id, sessionId: 'bot-group-member-old' }
const sender = { botId: peer.id, sessionId: 'bot-group-member-peer' }
const topic = { botId: bot.id, sessionId: 'bot-group-member-new' }
const group: BotGroup = {
  id: 'room',
  name: 'Release',
  hostId: 'local',
  folder: 'release',
  folderWorkspaceId: 'folder:release',
  revision: 1,
  createdAt: 1,
  members: [seat, sender],
  threads: [{ id: 'new', createdAt: 2, members: [topic] }],
  replyMode: { kind: 'all' }
}

const records = new Map([
  ['home', { provider: 'gemini' }],
  [seat.sessionId, { provider: 'claude' }],
  [topic.sessionId, { provider: 'codex' }],
  [sender.sessionId, { provider: 'unsupported' }]
])
vi.mock(
  '../native-chat/agent-session-wire/host/structured-agent-session-registry',
  async (load) => ({
    ...(await load<Record<string, unknown>>()),
    getStructuredAgentSessionHost: () => ({
      deps: { store: { getConversation: (id: string) => records.get(id) } }
    })
  })
)
vi.mock('./bot-group-delivery', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  deliverTurn: async () => 'fingerprint'
}))

function room() {
  const db = new OrchestrationDb(':memory:')
  onTestFinished(() => db.close())
  const runtime = new OrcaRuntimeService(null)
  vi.spyOn(runtime, 'getOrchestrationDb').mockReturnValue(db)
  vi.spyOn(runtime.bots, 'list').mockReturnValue([bot, peer])
  const groups = runtimeBotGroups(runtime)
  groups.store.put(group)
  vi.spyOn(groups, 'changed').mockImplementation(() => {})
  return { db, groups }
}

it('keeps the original seat on its own provider after a default switch and a new topic', async () => {
  const { groups } = room()
  const reserve = (threadId?: string) =>
    reserveGroupTurns(groups, botGroupRoom(group, threadId), threadId, [bot], [bot.id])
  expect((await reserve()).turns).toMatchObject([{ ...seat, agent: 'claude' }])
  expect((await reserve('new')).turns).toMatchObject([{ ...topic, agent: 'codex' }])
})

it('falls back to the bot default for unsupported and missing session records', async () => {
  const missing = { ...seat, sessionId: 'bot-group-member-missing' }
  const { turns } = await reserveGroupTurns(
    room().groups,
    { ...group, members: [sender, missing] },
    undefined,
    [bot, peer],
    [peer.id, bot.id]
  )
  expect(turns).toMatchObject([
    { ...sender, agent: peer.agent },
    { ...missing, agent: bot.agent }
  ])
})

it('records new peer mail on the receiving seat and keeps the original request', () => {
  const { db, groups } = room()
  const root = groups.store.append({
    id: 'post',
    groupId: group.id,
    author: { kind: 'owner' },
    text: 'Check release',
    createdAt: group.createdAt,
    turns: []
  })
  const admitted = db.admitBotRequest({
    rootKey: root.id,
    fromBotId: peer.id,
    toBotId: bot.id,
    purpose: 'question',
    depth: 1,
    record: JSON.stringify({
      group: {
        id: group.id,
        rootRequestId: root.id,
        rootSequence: root.sequence,
        sourceSessionId: sender.sessionId,
        targetSessionId: seat.sessionId
      }
    }),
    message: { from: sender.sessionId, to: seat.sessionId, subject: 'Release', type: 'question' }
  })
  if (admitted.kind !== 'sent') {
    throw new Error('Expected a new peer request')
  }
  const from = structuredMailSource({
    db,
    mailboxHandle: seat.sessionId,
    dispatchId: null,
    batch: [admitted.message],
    senderSnapshot: () => ({ name: peer.name, agent: null })
  })
  const append = vi.spyOn(groups.store, 'append')
  reserveGroupMailTurn(groups, {
    sessionId: seat.sessionId,
    operationId: 'op-mail',
    dispatchId: null,
    expectedRuntimeFence: 0,
    stillOwed: () => db.getMessageById(admitted.message.id)?.read === 0,
    body: { kind: 'message', role: 'user', blocks: [], from }
  })
  expect(append.mock.calls[0]?.[0]).toMatchObject({
    rootRequestId: 'post',
    rootSequence: 1,
    requester: { id: peer.id },
    turns: [{ ...seat, agent: 'claude', operationId: 'op-mail', mailbox: true }]
  })
})

it.each([undefined, 'automation-op'])(
  'records a room automation on its existing seat provider with message id %s',
  async (messageId) => {
    const { groups } = room()
    const append = vi.spyOn(groups.store, 'append')
    const sent = await sendBotGroupAutomationRun(
      groups,
      bot,
      seat.sessionId,
      'Check release',
      messageId ? { messageId } : undefined
    )
    expect(sent.sessionId).toBe(seat.sessionId)
    expect(sent.clientMessageId).toEqual(messageId ?? expect.any(String))
    expect(append.mock.calls[0]?.[0]).toMatchObject({
      turns: [{ ...seat, agent: 'claude', operationId: sent.clientMessageId }]
    })
  }
)
