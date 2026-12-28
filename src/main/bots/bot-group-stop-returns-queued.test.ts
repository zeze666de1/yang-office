import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  botGroupSavedTurnNoReplyKind,
  type BotGroup,
  type BotGroupMessage
} from '../../shared/bots/bot-group'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import {
  HOST_TEST_SESSION,
  HOST_TEST_THREAD
} from '../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { assertBotGroupQueuedMessageAllowed, runtimeBotGroups } from './bot-group-runtime'
import { queuedMessageReturnedNotice } from '../../shared/agent-session/view/structured-agent-session-queued-cards'

const holder: { host?: StructuredAgentSessionHost } = vi.hoisted(() => ({}))
vi.mock('./bot-structured-host', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  requireStructuredHost: async () => holder.host!
}))

const GROUP = 'room-1'
const ROOM_MESSAGE = 'room-msg-2'
let rig: QueuedMessageTestRig | undefined
let dir: string | undefined
let database: OrchestrationDb | undefined
afterEach(async () => {
  await rig?.dispose()
  rig = undefined
  holder.host = undefined
  database?.close()
  database = undefined
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('a Stop returns the queued card of a stopped turn and shows its room turn as not started', async () => {
  dir = mkdtempSync(join(tmpdir(), 'orca-stop-return-'))
  const db = new OrchestrationDb(join(dir, 'o.db'))
  database = db
  const bot = {
    id: 'bot-0',
    name: 'Scout',
    avatar: null,
    agent: 'claude',
    hostId: 'local',
    paused: false,
    folderWorkspaceId: 'f1'
  }
  const runtime = {
    getOrchestrationDb: () => db,
    bots: { assertEnabled() {}, enabled: () => true, list: () => [bot] },
    notifyBotGroupsChanged() {},
    ensureStructuredAgentSessionHost: async () => {},
    updateFolderWorkspace: async () => {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the group paths here only read these runtime ports.
  const orca = runtime as unknown as OrcaRuntimeService
  const groups = runtimeBotGroups(orca)
  rig = await createQueuedMessageTestRig({
    agent: 'claude',
    restartable: true,
    hostDeps: {
      assertQueuedMessageAllowed: (sessionId, messageId) =>
        assertBotGroupQueuedMessageAllowed(orca, sessionId, messageId)
    }
  })
  holder.host = rig.host
  const group: BotGroup = {
    id: GROUP,
    name: 'Release',
    hostId: 'local',
    revision: 1,
    folder: '/w',
    folderWorkspaceId: 'f1',
    createdAt: 0,
    members: [{ botId: 'bot-0', sessionId: HOST_TEST_SESSION }],
    replyMode: { kind: 'all' }
  }
  groups.store.put(group)

  await rig.workingSend()
  const queued = await rig.send('Behind the running turn', 'queue-if-active').result
  if (!queued.ok || !('queued' in queued.value)) {
    throw new Error('expected the send to queue')
  }
  const operationId = queued.value.queued.messageId
  const roomMessage: Omit<BotGroupMessage, 'sequence'> = {
    id: ROOM_MESSAGE,
    groupId: GROUP,
    author: { kind: 'owner' },
    text: 'Behind the running turn',
    createdAt: 1,
    turns: [
      {
        operationId,
        botId: 'bot-0',
        botName: 'Scout',
        avatar: null,
        agent: 'claude',
        sessionId: HOST_TEST_SESSION
      }
    ]
  }
  groups.store.append(roomMessage, new Map())

  const first = { sessionId: HOST_TEST_SESSION, throughSequence: 1 }
  // The second post reached the room while the earlier stop was in transit.
  groups.store.append({ ...roomMessage, id: 'next', turns: [] })
  expect(groups.store.message('next')?.sequence).toBe(2)
  const current = { ...first, throughSequence: 2 }
  await expect(groups.stop(GROUP, 'bot-0', undefined, first)).rejects.toThrow()
  await expect(groups.stop(GROUP, undefined, undefined, current)).rejects.toThrow()
  await expect(
    groups.stop(GROUP, 'bot-0', undefined, { ...current, sessionId: 'former-seat' })
  ).rejects.toThrow()
  expect(groups.store.get(GROUP).revision).toBe(1)
  expect(await rig.journal().queuedMessages.get(operationId)).toMatchObject({ state: 'waiting' })

  await groups.stop(GROUP, 'bot-0', undefined, current)

  const card = await rig.journal().queuedMessages.get(operationId)
  expect(card).toMatchObject({
    state: 'returned',
    holdReason: null,
    returnedRejection: { kind: 'cancelled', neverReachedAgent: true }
  })
  expect(
    queuedMessageReturnedNotice(
      {
        returnedReason: card!.returnedReason,
        returnedRejection: card!.returnedRejection ?? undefined
      },
      'Scout',
      []
    )
  ).toBe('withdrawn')
  const stopped = groups.store.message(ROOM_MESSAGE)!.turns[0]!
  expect(stopped).toMatchObject({ operationId, reply: null, outcome: 'cancellation' })
  expect(stopped.error).toBeUndefined()
  expect(stopped.failure).toBeUndefined()
  expect(stopped.durationMs).toBeUndefined()
  expect(botGroupSavedTurnNoReplyKind(stopped)).toBe('stopped')
  expect(rig.dispatch.mock.calls.some(([call]) => call.clientMessageId === operationId)).toBe(false)

  const later = await groups.send(
    {
      groupId: GROUP,
      messageId: mintAgentSessionOperationId(9),
      text: 'After the stop',
      revision: groups.store.room(GROUP, undefined).revision
    },
    {}
  )
  const laterOperation = later.turns[0]!.operationId
  await eventually(() =>
    expect(rig!.dispatch.mock.calls.some(([call]) => call.clientMessageId === laterOperation)).toBe(
      true
    )
  )
  expect(groups.store.message(later.id)!.turns[0]!.error).toBeUndefined()

  // The rig only admits the send. Settle its receipt before quit recovers it as unacknowledged.
  await rig.host.settleLateDispatch({
    sessionId: HOST_TEST_SESSION,
    clientMessageId: laterOperation,
    providerIdentity: {
      provider: 'claude',
      sessionId: HOST_TEST_THREAD,
      uuid: laterOperation
    }
  })
  expect((await rig.journal().reads.submission(laterOperation))?.dispatchState).toBe('accepted')

  const { conversationDelivery } = rig.host.collaboratorsForTests()
  await eventually(() => {
    expect(conversationDelivery.hasPendingWake(HOST_TEST_SESSION)).toBe(false)
    expect(conversationDelivery.loop.isRunning(HOST_TEST_SESSION)).toBe(false)
  })
})
