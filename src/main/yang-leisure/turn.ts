import type { Bot } from '../../shared/bot-types'
import type { LeisureOffer, LeisureRun } from '../../shared/yang-engines/leisure'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { agentSessionProviderHandleChainHead } from '../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { AutomationService } from '../automations/automation-service'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readAgentSessionRecordStore } from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { runtimeBotGroups } from '../bots/bot-group-runtime'
import { botTurns, runtimeBotAutomationSessions } from '../bots/bot-automation-sessions'
import { requireStructuredHost } from '../bots/bot-chat-session'
import { watchBotTurnEnds } from '../bots/bot-run-turn-watch'
import { systemBackgroundRunPower } from '../bots/bot-background-run-power'
import {
  awaitRunEnd,
  runGate,
  startWithinLimit,
  stopIfKept,
  watchBackgroundRun,
  type RunStart
} from '../bots/bot-background-run'
import { leisurePrompt, leisureResult } from './decision'

export function idleEmployee(runtime: OrcaRuntimeService, offer: LeisureOffer, own?: string) {
  if (!runtime.bots.enabled()) {
    return undefined
  }
  const bot = runtime.bots.list().find((b) => b.id === offer.botId && b.agent === offer.agent)
  if (
    !bot ||
    bot.paused ||
    bot.hostId !== 'local' ||
    runtime.unsettledBotSessions.has(bot.id, botTurns.running)
  ) {
    return undefined
  }
  const workspace = folderWorkspaceKey(bot.folderWorkspaceId)
  const records = readAgentSessionRecordStore()
  if (!records && own) {
    return undefined
  }
  const related =
    records?.listRecordsInWorkspace?.(workspace) ??
    records?.listRecords().filter((r) => r.location.workspaceId === workspace) ??
    []
  if (related.some((r) => r.sessionId !== own && botTurns.running(r.sessionId))) {
    return undefined
  }
  for (const group of runtimeBotGroups(runtime).store.list()) {
    for (const room of [group, ...(group.threads ?? [])]) {
      if (room.members.some((m) => m.botId === bot.id && botTurns.running(m.sessionId))) {
        return undefined
      }
    }
  }
  return bot
}

export async function meterLeisure(service: AutomationService, run: LeisureRun) {
  const record = readAgentSessionRecordStore()?.getRecord(run.id)
  if (!record || record.provider !== run.agent) {
    return {}
  }
  const providerId = agentSessionProviderHandleChainHead(record.providerHandleChain)?.handle
    .nativeId
  if (!providerId) {
    return {}
  }
  const usage = await service
    .usageClientFor(run.agent)
    ?.getAutomationRunUsage({
      worktreeId: record.location.workspaceId,
      terminalSessionId: null,
      providerSessionId: providerId,
      startedAt: run.at,
      completedAt: Date.now()
    })
    .catch(() => null)
  if (
    usage?.status !== 'known' ||
    usage.provider !== run.agent ||
    usage.providerSessionId !== providerId ||
    usage.attribution !== 'provider_session_time_window'
  ) {
    return { providerId }
  }
  return {
    providerId,
    tokens: usage.totalTokens ?? undefined,
    model: usage.model ?? undefined,
    usd:
      usage.estimatedCostSource === 'api_equivalent'
        ? (usage.estimatedCostUsd ?? undefined)
        : undefined
  }
}

export async function takeLeisureTurn(
  runtime: OrcaRuntimeService,
  bot: Bot,
  offer: LeisureOffer,
  run: LeisureRun,
  active: () => boolean,
  record: (r: LeisureRun) => Promise<void>
): Promise<LeisureRun> {
  const power = systemBackgroundRunPower()
  const sessions = runtimeBotAutomationSessions(runtime, { refuseDuringShutdown: true })
  const stop = { stopTurn: botTurns.stop, turnRunning: botTurns.running }
  const sessionId = run.id
  const launch = JSON.stringify(bot.launch)
  const stillFree = () => {
    const live = active() && idleEmployee(runtime, offer, sessionId)
    return !!live && JSON.stringify(live.launch) === launch
  }
  const gate = runGate(power, { scheduled: true, mayStart: stillFree })
  const watch = watchBackgroundRun(power, sessionId)
  let start: RunStart | undefined
  let recording: Promise<void> | undefined
  let sent = false
  try {
    const text = leisurePrompt(offer)
    start = startWithinLimit(
      watch,
      {
        setup: async () => watchBotTurnEnds(await requireStructuredHost(runtime)),
        start: async () => {
          await gate.beforeFirstMessage()
          const send = await sessions.startConversation(bot, {
            sessionId,
            title: '员工休闲',
            text,
            run: { quoted: [[0, text.length]] },
            actsFor: { actsFor: [{ kind: 'unknown' }] },
            // This is the last awaitable hook. Delivery itself must still make a synchronous decision.
            beforeFirstMessage: async () => {
              await gate.beforeFirstMessage()
              recording = record({ ...run, status: 'running' })
              await recording
            },
            beforeDelivery: () => {
              if (!gate.beforeDelivery()) {
                return false
              }
              // Registration can succeed with a withdrawn message, or finish after shutdown.
              sent = true
              return true
            }
          })
          gate.afterStart()
          if (!sent) {
            throw new Error('leisure_message_not_admitted')
          }
          return send
        },
        stopTurn: () => botTurns.stop(sessionId)
      },
      120_000
    )
    gate.attach(start)
    const ended = await awaitRunEnd(watch, stop, sessionId, start)
    return leisureResult(run, offer, ended, sent, stillFree)
  } catch {
    if (sent) {
      await stopIfKept(gate, stop, sessionId, start)
    }
    return leisureResult(run, offer, undefined, sent, stillFree)
  } finally {
    gate.finish()
    start?.dispose()
    watch.end()
    runtime.unsettledBotSessions.finish(bot.id, sessionId, botTurns.running, sessions.release)
    // A failed write must reach the IPC caller, even when the start converted it to a refusal.
    await recording
  }
}
