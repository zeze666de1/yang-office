import type { AgentSessionStatusSummary } from '../agent-session/agent-session-wire'
import type { ReadonlyAutomationRun } from '../automations/history/automation-run'
import type { Bot } from '../bot-types'
import { isLeisureSession } from './leisure'
import { isBotGroupMemberSession, type BotGroup } from '../bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../execution-host/execution-host'
import { folderWorkspaceKey } from '../workspace/identity/workspace-scope'

export type OfficeSession = {
  bot: Bot
  group?: BotGroup
  threadId?: string
  title: string
  summary: AgentSessionStatusSummary
  live: boolean
  home: boolean
}

export function officeSessions(
  people: readonly Bot[],
  groups: readonly BotGroup[],
  summaries: ReadonlyMap<string, AgentSessionStatusSummary>,
  live: (id: string) => boolean
): OfficeSession[] {
  const local = people.filter((p) => p.hostId === LOCAL_EXECUTION_HOST_ID)
  const byId = new Map(local.map((p) => [p.id, p]))
  const byHome = new Map<string, Bot | null>()
  for (const bot of local) {
    const id = folderWorkspaceKey(bot.folderWorkspaceId)
    byHome.set(id, byHome.has(id) ? null : bot)
  }
  const seats = new Map<
    string,
    Pick<OfficeSession, 'bot' | 'group' | 'threadId' | 'title'> | null
  >()
  for (const group of groups) {
    if (group.hostId !== LOCAL_EXECUTION_HOST_ID) {
      continue
    }
    for (const room of [group, ...(group.threads ?? [])]) {
      for (const formerId of room.formerSessionIds ?? []) {
        seats.set(formerId, null)
      }
      const thread = 'name' in room ? undefined : room
      for (const { sessionId, botId } of room.members) {
        const bot = byId.get(botId)
        seats.set(
          sessionId,
          bot && !seats.has(sessionId)
            ? {
                group,
                bot,
                threadId: thread?.id,
                title: thread ? `${group.name} · ${thread.title || '群话题'}` : group.name
              }
            : null
        )
      }
    }
  }
  const result: OfficeSession[] = []
  for (const [id, summary] of summaries) {
    if (summary.sessionId !== id || isLeisureSession(id)) {
      continue
    }
    const seat = seats.get(id)
    if (seat && seat.group) {
      if (
        summary.workspaceId === folderWorkspaceKey(seat.group.folderWorkspaceId) ||
        summary.workspaceId === folderWorkspaceKey(seat.bot.folderWorkspaceId)
      ) {
        result.push({ ...seat, summary, live: live(id), home: false })
      }
      continue
    }
    if (seats.has(id) || isBotGroupMemberSession(id)) {
      continue
    }
    const bot = byHome.get(summary.workspaceId)
    if (!bot) {
      continue
    }
    const home = bot.chatSessionId === id
    result.push({
      bot,
      home,
      summary,
      live: live(id),
      title: home ? '主会话' : summary.conversationName || '其他会话'
    })
  }
  return result.sort((a, b) => b.summary.updatedAt - a.summary.updatedAt)
}

export function inScope(row: OfficeSession, personId?: string, projectId?: string) {
  return (
    (!personId || row.bot.id === personId) &&
    (!projectId || row.group?.id === projectId || row.threadId === projectId)
  )
}

export type UsageSource = 'codex' | 'claude' | 'opencode'
export type UsageLine = {
  source: UsageSource
  sessionId: string
  lastActiveAt: string
  model: string | null
  tokens: number
  input: number
  output: number
  cache: number
}

export function usageSource(agent: string): UsageSource | undefined {
  if (agent === 'opencode2') {
    return 'opencode'
  }
  if (agent === 'opencode' || agent === 'codex' || agent === 'claude') {
    return agent
  }
  return undefined
}

export function attributeUsage(sessions: readonly OfficeSession[], lines: readonly UsageLine[]) {
  const owners = new Map<string, OfficeSession | null>()
  const key = (source: string, id: string) => JSON.stringify([source, id])
  for (const session of sessions) {
    const { agent, providerSession } = session.summary
    const source = usageSource(agent)
    if (!source || !providerSession?.id) {
      continue
    }
    const id = key(source, providerSession.id)
    owners.set(id, owners.has(id) ? null : session)
  }
  const unique = new Map<string, UsageLine | null>()
  for (const line of lines) {
    const id = key(line.source, line.sessionId)
    const previous = unique.get(id)
    if (previous === undefined) {
      unique.set(id, line)
    } else if (JSON.stringify(previous) !== JSON.stringify(line)) {
      unique.set(id, null)
    }
  }
  const rows: { session: OfficeSession; line: UsageLine }[] = []
  for (const [id, line] of unique) {
    const session = owners.get(id)
    if (line && session && Number.isSafeInteger(line.tokens) && line.tokens >= 0) {
      rows.push({ session, line })
    }
  }
  return rows.sort((a, b) => Date.parse(b.line.lastActiveAt) - Date.parse(a.line.lastActiveAt))
}

export type RunReceipt = {
  id: string
  sessionId: string
  providerId: string
  source: UsageSource
  at: number
  tokens: number | null
  model: string | null
  estimate: number | null
}

export function receiptForRun(
  run: Pick<ReadonlyAutomationRun, 'id' | 'status' | 'sessionKind' | 'chatSessionId' | 'usage'>
): RunReceipt | null {
  const usage = run.usage
  if (
    run.status !== 'completed' ||
    run.sessionKind !== 'chat' ||
    !run.chatSessionId ||
    usage?.status !== 'known' ||
    !usage.provider ||
    !usage.providerSessionId ||
    usage.attribution !== 'provider_session_time_window'
  ) {
    return null
  }
  return {
    id: run.id,
    sessionId: run.chatSessionId,
    source: usage.provider,
    providerId: usage.providerSessionId,
    at: usage.collectedAt,
    tokens: usage.totalTokens,
    model: usage.model,
    estimate: usage.estimatedCostSource === 'api_equivalent' ? usage.estimatedCostUsd : null
  }
}

export function matchesReceipt(session: OfficeSession, run: RunReceipt) {
  return (
    run.sessionId === session.summary.sessionId &&
    run.source === usageSource(session.summary.agent) &&
    run.providerId === session.summary.providerSession?.id
  )
}
