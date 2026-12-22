import { expect, it } from 'vitest'
import { chatPaneKey } from '../agent-session/view/chat-pane-address'
import { structuredAgentSessionAgentStatus } from '../agent-session/view/structured-agent-session-agent-status'
import type { AgentStatusEntry } from '../agent-status/contracts/agent-status-types'
import { botGroupActivity, botGroupStatus, botGroupStatusOf } from './bot-group-status'
import { rollUpBotStatus } from './bot-sidebar-workspaces'

const now = 5_000_000
const group = {
  members: [{ botId: 'qa', sessionId: 'review' }],
  threads: [{ id: 'thread', createdAt: 1, members: [{ botId: 'qa', sessionId: 'second' }] }]
}

function row(
  session: string,
  summary: Parameters<typeof structuredAgentSessionAgentStatus>[0]
): AgentStatusEntry {
  const { mainAgent, ...status } = structuredAgentSessionAgentStatus(summary)
  return {
    ...status,
    mainAgent: { ...mainAgent, stateStartedAt: now },
    paneKey: chatPaneKey(session),
    stateStartedAt: now,
    updatedAt: now,
    prompt: '',
    stateHistory: []
  }
}

const observer = row('review', {
  status: 'idle',
  turnOutcome: 'success',
  childWork: [{ kind: 'command', state: 'working' }]
})

it('shows background monitoring separately while preserving both native group dots', () => {
  const rows = new Map([[observer.paneKey, observer]])
  expect(botGroupActivity(group, rows, now)).toBe('monitoring')
  expect(botGroupStatus(group, rows, now)).toBe('working')
  expect(botGroupStatusOf(group, (key) => rows.get(key))).toBe('working')
  const finished = row('review', { status: 'idle', turnOutcome: 'success' })
  rows.set(finished.paneKey, finished)
  expect(botGroupActivity(group, rows, now)).toBeNull()
  expect(botGroupStatus(group, rows, now)).toBeNull()
})

it('counts an active agent or another thread until its own end and prioritizes prompts', () => {
  const rows = new Map([[observer.paneKey, observer]])
  const peer = row('second', { status: 'working' })
  rows.set(peer.paneKey, peer)
  expect(botGroupActivity(group, rows, now)).toBe('working')
  rows.set(
    peer.paneKey,
    row('second', { status: 'idle', childWork: [{ kind: 'agent', state: 'working' }] })
  )
  expect(botGroupActivity(group, rows, now)).toBe('working')
  rows.set(peer.paneKey, row('second', { status: 'attention' }))
  expect(botGroupActivity(group, rows, now)).toBe('permission')
  rows.set(peer.paneKey, { ...peer, restoredUnconfirmed: true })
  expect(botGroupActivity(group, rows, now)).toBe('monitoring')
  rows.set(observer.paneKey, { ...observer, updatedAt: 0 })
  expect(botGroupActivity(group, rows, now)).toBeNull()
})

it('does not let the first monitor hide work on a different workspace', () => {
  expect(rollUpBotStatus('monitoring', ['working'])).toBe('working')
  expect(rollUpBotStatus('done', ['monitoring', 'working'])).toBe('working')
  expect(rollUpBotStatus('working', ['monitoring', 'permission'])).toBe('permission')
  expect(rollUpBotStatus('inactive', ['monitoring'])).toBe('monitoring')
})

it('requires a confirmed lead end before it separates monitoring from active work', () => {
  const rows = new Map([[observer.paneKey, observer]])
  rows.set(observer.paneKey, { ...observer, mainAgent: { state: 'working', stateStartedAt: now } })
  expect(botGroupActivity(group, rows, now)).toBe('working')
  rows.set(observer.paneKey, { ...observer, mainAgent: undefined })
  expect(botGroupActivity(group, rows, now)).toBe('working')
})
