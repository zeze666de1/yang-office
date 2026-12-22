import { useMemo } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { reportIssue, updateDesk, useOfficeInbox } from '../chat/inbox-store'
import { useCompany, type OfficePerson } from '../company/roster'
import { useLifePreferences } from '../life/preferences'
import { growthMap, type Growth } from './profile'

export type { Growth } from './profile'

type Inbox = ReturnType<typeof useOfficeInbox>
type Snapshot = { rows: Delivery[] | null; problem?: string; requests: Inbox['requests'] }
const unavailable = '交付柜暂时不可用。'
let refreshing: Promise<void> | undefined

export function refreshGrowth(): void {
  refreshing ??= updateDesk({ action: 'list' })
    .then(
      () => reportIssue('desk', null),
      () => reportIssue('desk', unavailable)
    )
    .finally(() => {
      refreshing = undefined
    })
}

export function useGrowthSource(): Snapshot {
  const { deliveries, deskLoaded, issues, requests } = useOfficeInbox()
  if (issues.includes(unavailable)) {
    return { rows: null, problem: unavailable, requests }
  }
  return { rows: deskLoaded ? deliveries : null, requests }
}

export function useGrowth(people: OfficePerson[]): ReadonlyMap<string, Growth> {
  const { people: all, bots, groups, directory, state, problem } = useCompany()
  const { rows, requests } = useGrowthSource()
  const settings = useLifePreferences()
  const now = useNow(60_000)
  return useMemo(
    () =>
      growthMap(
        people,
        { people: all, bots, groups, directory, state, problem },
        rows,
        settings,
        now,
        requests
      ),
    [people, all, bots, groups, directory, state, problem, rows, settings, now, requests]
  )
}
