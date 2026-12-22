import type { BotGroupTurn } from '../../../../shared/bots/bot-group'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { latestNativeChatUsageLimitCut } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { getIntlLocaleForCopy } from '@/i18n/i18n'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { agentSessionFailureSentence } from '../../../../shared/agent-session/failures/agent-session-failure-words'
import {
  type AgentSessionUsageLimit,
  formatUsageLimitResetClock
} from '../../../../shared/agent-session/failures/agent-session-usage-limit'
import { validResetAt } from '../../../../shared/agent-usage/rate-limits/rate-limit-reset-format'
import { sayAgentSessionFailureTranslated } from '../native-chat/messages/notices/agent-session-failure-words-text'
import { useUsageLimitContinueClock } from '../native-chat/usage/use-usage-limit-continue-clock'

export function BotGroupTurnFailure({
  turn,
  rejection,
  items
}: {
  turn: BotGroupTurn
  rejection: string | null
  items: readonly AgentJournalRenderItem[]
}) {
  const languageRevision = useUiLanguageRevision()
  if (rejection) {
    return (
      <p role="alert" className="text-sm text-chat-warning [overflow-wrap:anywhere]">
        {rejection}
      </p>
    )
  }
  if (turn.revoked || turn.continuedBy || (turn.outcome && turn.outcome !== 'failure')) {
    return null
  }
  // These rows already belong to this member's operation. Later room posts cannot clear its history.
  const limit = latestNativeChatUsageLimitCut(items, [])
  return limit ? <GroupUsageLimit key={languageRevision} agent={turn.agent} limit={limit} /> : null
}

// A room has no per-member usage-limit dock. Keep the provider's personal detail out of the room.
function GroupUsageLimit({
  agent,
  limit
}: {
  agent: BotGroupTurn['agent']
  limit: AgentSessionUsageLimit
}) {
  const reset = validResetAt(limit.resetsAt) ?? undefined
  const passed = useUsageLimitContinueClock(reset)
  const text = agentSessionFailureSentence(
    { kind: 'usageLimitReached', usageLimit: limit },
    'row',
    {
      agentName: structuredAgentLabel(agent),
      usageLimitReset: (at) =>
        passed || reset === undefined
          ? null
          : formatUsageLimitResetClock(
              at,
              undefined,
              getIntlLocaleForCopy('components.native-chat.failureWords.usageLimitResetsAt')
            )
    },
    sayAgentSessionFailureTranslated
  )
  return <p className="text-sm text-chat-warning [overflow-wrap:anywhere]">{text}</p>
}
