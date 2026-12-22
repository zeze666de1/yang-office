import type { StructuredRoomTools } from '@/components/native-chat/native-chat-view-types'
import type { useStructuredAgentSession } from '@/components/native-chat/session/structured/use-structured-agent-session'
import { structuredAgentTurnAnchors } from '../../../../../shared/native-chat/transcript/turns/native-chat-turn-membership'
import { agentJournalSubmissionKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { isRootAgentJournalItem } from '../../../../../shared/agent-session/journal/agent-session-journal-producer'
import type { BotGroupRoomTools } from '@/components/bots/BotGroupChat'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { Bot } from '../../../../../shared/bot-types'
import type { AgentSessionThreadGoalChange } from '../../../../../shared/agent-session/thread-goals/agent-session-thread-goal-wire'
import { structuredAgentSessionGoalObjective } from '../../../../../shared/agent-session/view/structured-agent-session-goal-mode'

export type Session = StructuredRoomTools['session'] &
  Partial<
    Pick<
      ReturnType<typeof useStructuredAgentSession>,
      'liveJournalItems' | 'submissions' | 'latestTurn'
    >
  >

// A preference is next-turn intent. Only the accepted opener of a real root turn identifies
// what that turn ran with. An in-turn correction and a queued send must never replace it.
export function lastModeRun(session?: Session) {
  const items = session?.liveJournalItems
  const submissions = session?.submissions
  if (!session?.readCurrent || !items?.length || !submissions?.length) {
    return null
  }
  const latest = session.latestTurn
  const row = items.findLast((item) => item.body.kind === 'turn' && isRootAgentJournalItem(item))
  if (!row || row.body.kind !== 'turn' || (latest && latest.itemId !== row.itemId)) {
    return null
  }
  const id = structuredAgentTurnAnchors(items, submissions, latest).get(row.itemId)
  const opener = submissions.find(
    (entry) => agentJournalSubmissionKey(entry.clientMessageId) === id
  )
  if (
    !opener ||
    opener.dispatchState !== 'accepted' ||
    opener.answeredInTurn ||
    opener.notAnswered ||
    opener.recovered ||
    !opener.providerItemId ||
    (opener.handoverRecorded && opener.handedOverAt === undefined)
  ) {
    return null
  }
  const mode = opener.options?.interactionMode
  return mode ? { mode, running: row.body.state === 'running' } : null
}

// The uploader may belong to the first seat. The recipient of a mode change never does by default.
export function roomRecipient(
  group: BotGroup,
  people: readonly Bot[],
  tools: Pick<BotGroupRoomTools, 'recipientId' | 'recipientSessionId' | 'sessions'>
) {
  const seat = group.members.find(
    (m) => m.botId === tools.recipientId && m.sessionId === tools.recipientSessionId
  )
  const person = people.find((p) => p.hostId === group.hostId && p.id === seat?.botId)
  return seat && person
    ? { person, id: seat.sessionId, session: tools.sessions.get(seat.sessionId) }
    : null
}

export function planControl(session?: Session) {
  const descriptor = session?.optionSnapshot.find((entry) => entry.id === 'interactionMode')
  if (!session || descriptor?.transport !== 'agent-session' || descriptor.kind.type !== 'select') {
    return null
  }
  const plan = descriptor.kind.currentValue === 'plan'
  const next = plan ? 'default' : 'plan'
  if (!descriptor.kind.choices.some((item) => item.value === next)) {
    return null
  }
  const allowed = () =>
    Boolean(
      session.readCurrent &&
      !session.sendOut &&
      descriptor.settable &&
      session.optionSurface.admits?.('interactionMode', next)
    )
  return {
    plan,
    // Orca projects even saved interactionMode as dispatched when the provider omits
    // current.confirmed. It is never an assertion about an already running turn.
    selected:
      session.readCurrent &&
      descriptor.valueSource !== 'unknown' &&
      descriptor.valueSource !== 'default',
    available: allowed(),
    change: async () =>
      allowed() && session.setStructuredOption('interactionMode', next, { requireConfirmed: true })
  }
}

export async function changeGoal(
  session: Session,
  change: AgentSessionThreadGoalChange,
  direct?: StructuredRoomTools['transport']
) {
  const control = session.threadGoal
  if (!session.readCurrent || session.sendOut || !control?.hostChanges || control.pending) {
    return 'refused'
  }
  if (change.kind !== 'set') {
    return control.change(change)
  }
  const objective = structuredAgentSessionGoalObjective(change.objective)
  if (!objective) {
    return 'refused'
  }
  if (direct) {
    return direct.threadGoal?.setObjective(objective) ?? 'refused'
  }
  return control.change({ kind: 'set', objective })
}
