import { useEffect, useSyncExternalStore } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { LeisureRun } from '../../../../../shared/yang-engines/leisure'
import { leisureUsage } from '../../../../../shared/yang-engines/leisure-usage'
import {
  usageSource,
  type UsageLine,
  type UsageSource
} from '../../../../../shared/yang-engines/ledger'

type CheckedUsage = {
  profile: string
  runId: string
  rows: Map<string, LeisureRun>
}
let checked: CheckedUsage | undefined
let pending: Pick<CheckedUsage, 'profile' | 'runId'> | undefined
const listeners = new Set<() => void>()

function publish(value: CheckedUsage) {
  checked = value
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function loadUsageBook(source: UsageSource) {
  return import('./usage-book').then(({ loadBook }) => loadBook(source, 'all'))
}

export function useLeisureUsage(
  runs: LeisureRun[] | undefined,
  lines: UsageLine[] | undefined,
  work: ReadonlySet<string> | undefined
) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const cache = useSyncExternalStore(
    subscribe,
    () => checked,
    () => undefined
  )
  useEffect(() => {
    const latest = runs?.[0]
    if (!profile || !runs || !latest) {
      return
    }
    const runId = latest.id
    if (lines) {
      const rows = new Map(leisureUsage(runs, lines, work).map((r) => [r.id, r]))
      pending = undefined
      publish({ profile, runId, rows })
      return
    }
    const source = usageSource(latest.agent)
    if (
      !source ||
      !latest.providerId ||
      latest.tokens !== undefined ||
      (checked?.profile === profile && checked.runId === runId) ||
      (pending?.profile === profile && pending.runId === runId)
    ) {
      return
    }
    const request = { profile, runId }
    pending = request
    void loadUsageBook(source)
      .then((book) => {
        if (pending === request) {
          const rows = new Map(leisureUsage(runs, book.lines).map((r) => [r.id, r]))
          publish({ profile, runId, rows })
        }
      })
      .catch(() => {
        // A missing local scan leaves the charge unknown.
      })
      .finally(() => {
        if (pending === request) {
          pending = undefined
        }
      })
  }, [profile, runs, lines, work])
  if (lines) {
    return leisureUsage(runs ?? [], lines, work)
  }
  return (runs ?? []).map((run) => {
    const row = cache && cache.profile === profile ? cache.rows.get(run.id) : undefined
    return row && row.providerId === run.providerId && row.agent === run.agent
      ? { ...run, tokens: row.tokens, model: row.model, usd: row.usd }
      : run
  })
}
