import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useHostBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { openBotSession } from '@/components/bots/bot-session-open'
import { botAgentLabel, botErrorMessage } from '@/components/bots/bot-presentation'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { isBotAgent } from '../../../../../shared/bot-types'
import { officeSessions, type OfficeSession } from '../../../../../shared/yang-engines/ledger'

export function useOfficeSessions() {
  const people = useHostBots('local')
  const groups = useBotGroups()
  const feed = useMemo(() => getStructuredAgentSessionStatusFeed({ kind: 'local' }), [])
  const [, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((n) => n + 1), [])
  useEffect(() => {
    const stop = feed.subscribe(refresh)
    const release = feed.activate()
    refresh()
    return () => {
      stop()
      release()
    }
  }, [feed, refresh])
  const sessions = officeSessions(
    people,
    groups,
    feed.getSnapshot(),
    (id) => feed.getSessionObservation(id) === 'live'
  )
  return { people, groups, sessions }
}

export function engineName(agent: string) {
  return isBotAgent(agent) ? botAgentLabel(agent) : agent
}

export function openSource(row: OfficeSession) {
  if (row.group) {
    void openBotGroup(row.group, row.threadId).catch((error: unknown) =>
      toast.error(botErrorMessage(error))
    )
  } else {
    openBotSession(row.bot, row.summary.sessionId)
  }
}
