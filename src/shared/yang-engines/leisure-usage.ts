import type { LeisureRun } from './leisure'
import { usageSource, type UsageLine } from './ledger'

export function leisureUsage(
  all: readonly LeisureRun[],
  lines: readonly UsageLine[],
  work: ReadonlySet<string> = new Set()
) {
  const ids = new Set<string>()
  const conflicts = new Set(work)
  const key = (run: LeisureRun) => JSON.stringify([usageSource(run.agent), run.providerId])
  for (const run of all) {
    if (!run.providerId) {
      continue
    }
    const id = key(run)
    if (ids.has(id)) {
      conflicts.add(id)
    }
    ids.add(id)
  }
  const totals = new Map<string, UsageLine | null>()
  for (const line of lines) {
    const id = JSON.stringify([line.source, line.sessionId])
    totals.set(id, totals.has(id) ? null : line)
  }
  return all.map((run) => {
    if (!run.providerId) {
      return run
    }
    const id = key(run)
    if (conflicts.has(id)) {
      return { ...run, tokens: undefined, usd: undefined }
    }
    const found = totals.get(id)
    if (!found || !Number.isSafeInteger(found.tokens) || found.tokens < 0) {
      return run
    }
    return {
      ...run,
      tokens: run.tokens ?? found.tokens,
      model: run.model ?? found.model ?? undefined
    }
  })
}

export function leisureTotal(runs: readonly LeisureRun[]) {
  const started = runs.filter((r) => r.status !== 'preparing' && r.status !== 'withheld')
  const counted = started.filter((r) => r.tokens !== undefined)
  const priced = started.filter((r) => r.usd !== undefined)
  return {
    count: started.length,
    tokens: counted.length ? counted.reduce((n, r) => n + (r.tokens ?? 0), 0) : null,
    usd: priced.length ? priced.reduce((n, r) => n + (r.usd ?? 0), 0) : null,
    missingTokens: started.length - counted.length,
    missingPrices: started.length - priced.length
  }
}
