import { useEffect, useMemo, useState } from 'react'
import { callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '../../../../../shared/bot-types'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { trialRows, type SessionRow } from './history'

type Details = Map<string, AgentJournalRenderItem[]>
const empty = new Map<string, AgentJournalRenderItem[]>()
export function useTrialDetails(
  rows: SessionRow[],
  host: Bot | null,
  enabled: boolean,
  revision: number
) {
  const [details, setDetails] = useState<{ key: string; items: Details; incomplete: boolean }>()
  const hostId = host?.hostId
  const personId = host?.id
  const key = useMemo(
    () =>
      JSON.stringify(
        enabled && personId
          ? [
              ...new Set([
                ...trialRows(rows),
                ...rows.filter(({ turn }) => turn.botId === personId)
              ])
            ]
              .filter(
                ({ turn }) => !turn.frozenItems?.length && !turn.error && turn.reply !== undefined
              )
              .slice(0, 6)
              .map(({ post, turn }) => ({
                groupId: post.groupId,
                threadId: post.threadId,
                operationId: turn.operationId
              }))
          : []
      ),
    [enabled, rows, personId]
  )
  useEffect(() => {
    if (key === '[]' || !hostId) {
      return
    }
    const abort = new AbortController()
    const requests: { groupId: string; threadId?: string; operationId: string }[] = JSON.parse(key)
    const items: Details = new Map()
    let incomplete = false
    async function read() {
      for (const request of requests) {
        if (abort.signal.aborted || !hostId) {
          return
        }
        try {
          const result = await callBotRpc<{ items: AgentJournalRenderItem[] }>(
            { hostId },
            'bots.groups.turnRows',
            request,
            { signal: abort.signal, abortableLocal: true }
          )
          items.set(request.operationId, result.items)
        } catch {
          incomplete = true
        }
      }
      if (!abort.signal.aborted) {
        setDetails({ key, items, incomplete })
      }
    }
    void read()
    return () => abort.abort()
  }, [key, hostId, revision])
  return details?.key === key ? details : { items: empty, incomplete: false }
}
