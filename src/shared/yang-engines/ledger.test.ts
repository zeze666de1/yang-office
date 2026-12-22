import { expect, it } from 'vitest'
import type { AgentSessionStatusSummary } from '../agent-session/agent-session-wire'
import { makeTestBot } from '../bots/bot.test-fixture'
import type { BotGroup } from '../bots/bot-group'
import {
  attributeUsage,
  inScope,
  matchesReceipt,
  officeSessions,
  receiptForRun,
  type UsageLine
} from './ledger'

const a = makeTestBot({ id: 'a', chatSessionId: 'home' })
const b = makeTestBot({ id: 'b', folderWorkspaceId: 'w2' })
const seat = 'bot-group-member-1'
const group: BotGroup = {
  id: 'g',
  hostId: 'local',
  name: 'Group',
  folder: 'g',
  folderWorkspaceId: 'wg',
  createdAt: 1,
  revision: 1,
  replyMode: { kind: 'all' },
  members: [],
  formerSessionIds: ['former'],
  threads: [{ id: 'thread', createdAt: 1, members: [{ botId: 'b', sessionId: seat }] }]
}
function status(
  sessionId: string,
  id: string,
  workspaceId = 'folder:w1',
  agent: AgentSessionStatusSummary['agent'] = 'codex'
): [string, AgentSessionStatusSummary] {
  return [
    sessionId,
    {
      sessionId,
      workspaceId,
      agent,
      status: 'idle',
      latestPrompt: '',
      updatedAt: 1,
      providerSession: { key: 'session_id', id }
    }
  ]
}
const line: UsageLine = {
  source: 'codex',
  sessionId: 'native',
  lastActiveAt: '2026-12-20T12:00:00Z',
  model: null,
  tokens: 5,
  input: 3,
  output: 2,
  cache: 0
}

it('charges only a unique native session and keeps same-named employees and thread seats separate', () => {
  const people = [a, b]
  const entries = [
    status('home', 'own'),
    status('former', 'old'),
    status(seat, 'native', 'folder:wg'),
    status('other', 'native', 'folder:w1', 'claude')
  ]
  const sessions = officeSessions(people, [group], new Map(entries), () => true)
  expect(sessions.map((row) => row.summary.sessionId)).toEqual(['home', seat, 'other'])
  const matched = attributeUsage(sessions, [line, line])
  expect(matched).toHaveLength(1)
  expect(inScope(matched[0].session, 'b', 'thread')).toBe(true)
  expect(inScope(matched[0].session, 'a', 'g')).toBe(false)
  expect(attributeUsage(sessions, [line, { ...line, tokens: 6 }])).toEqual([])
  const conflict = officeSessions(
    people,
    [group],
    new Map([...entries, status('home', 'native')]),
    () => true
  )
  expect(attributeUsage(conflict, [line])).toEqual([])
  const ambiguousHome = officeSessions(
    [a, { ...b, folderWorkspaceId: 'w1' }],
    [],
    new Map([status('home', 'own')]),
    () => true
  )
  expect(ambiguousHome).toEqual([])
})

it('binds a known run to the exact chat, provider and provider session, preserving unknown prices', () => {
  const session = officeSessions([a], [], new Map([status('home', 'native')]), () => true)[0]
  const run = {
    id: 'r',
    status: 'completed',
    sessionKind: 'chat',
    chatSessionId: 'home',
    usage: {
      status: 'known',
      provider: 'codex',
      model: null,
      inputTokens: 3,
      outputTokens: 2,
      cacheReadTokens: null,
      cacheWriteTokens: null,
      reasoningOutputTokens: null,
      totalTokens: 5,
      estimatedCostUsd: 0,
      estimatedCostSource: null,
      providerSessionId: 'native',
      attribution: 'provider_session_time_window',
      collectedAt: 1,
      unavailableReason: null,
      unavailableMessage: null
    }
  } as const
  const item = receiptForRun(run)
  expect(item?.estimate).toBeNull()
  expect(
    receiptForRun({ ...run, usage: { ...run.usage, estimatedCostSource: 'api_equivalent' } })
      ?.estimate
  ).toBe(0)
  expect(receiptForRun({ ...run, usage: { ...run.usage, status: 'unavailable' } })).toBeNull()
  if (!item) {
    throw new Error('Missing receipt')
  }
  expect(matchesReceipt(session, item)).toBe(true)
  expect(matchesReceipt(session, { ...item, sessionId: 'other' })).toBe(false)
  expect(matchesReceipt(session, { ...item, providerId: 'other' })).toBe(false)
  expect(matchesReceipt(session, { ...item, source: 'claude' })).toBe(false)
})
