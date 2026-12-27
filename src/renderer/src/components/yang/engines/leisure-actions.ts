import type { Growth } from '../growth/profile'
import type { Company } from '../company/roster'
import type { WorkOrder } from '../works'
import type { Space } from '../space'
import type { Place } from '../building/places'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import type { LeisureChoice, LeisureRun } from '../../../../../shared/yang-engines/leisure'

export type LeisureContext = {
  person: Growth
  company: Company
  growth: ReadonlyMap<string, Growth>
  orders: readonly WorkOrder[]
  completedTurns?: number
  site?: { space: Space; places: readonly Place[] }
}
export type LeisureAction = LeisureChoice & {
  apply: (run: {
    id: string
    reason: string
    active: () => boolean
  }) => string | undefined | Promise<string | undefined>
}
export type LeisureProvider = (context: LeisureContext) => readonly LeisureAction[]
const providers = new Set<LeisureProvider>()

// A pending choice must still be offered when the host asks us to apply it.
export function completedTurns(id: string, runs: readonly LeisureRun[]) {
  let turns = 0
  for (const run of runs) {
    if (run.botId === id && (run.status === 'applied' || run.status === 'rest')) {
      turns++
    }
  }
  return turns
}

export function wearWindow<T extends { slot: string; selected: boolean }>(
  { person, completedTurns: turn = 0 }: LeisureContext,
  options: readonly T[],
  limit: 2 | 3
) {
  if (options.length <= limit) {
    return options.filter((item) => !item.selected)
  }
  const seed = Number.parseInt(englishTextHash(`${person.id}/${options[0].slot}`), 16)
  const pages = Math.ceil(options.length / limit)
  // Shift the starting item after each pass, even when the limit divides the pool evenly.
  const start = (seed + (turn % pages) * limit + Math.floor(turn / pages)) % options.length
  return [...options.slice(start), ...options.slice(0, start)]
    .filter((item) => !item.selected)
    .slice(0, limit)
}

export function freeForLeisure(p: Growth) {
  return p.seated && (!p.status || p.status === 'done') && !p.bubble && !p.followUpId
}

export function registerLeisureActions(provider: LeisureProvider): () => void {
  providers.add(provider)
  return () => {
    providers.delete(provider)
  }
}

export function availableLeisureActions(context: LeisureContext): LeisureAction[] {
  const actions: LeisureAction[] = []
  for (const provider of providers) {
    try {
      actions.push(...provider(context))
    } catch {
      // A temporarily unavailable room cannot offer a valid action.
    }
  }
  return actions
}
