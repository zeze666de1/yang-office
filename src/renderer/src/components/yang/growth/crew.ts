import { useMemo } from 'react'
import { crewFor, type CrewEvidence } from '../../../../../shared/yang-crew'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { cardOf, saveCard, type Card } from '../../../../../shared/yang-company/directory'
import { updateDesk } from '../chat/inbox-store'
import { commitDirectory } from '../company/directory-store'
import type { Company } from '../company/roster'
import { useGrowthSource } from './use-growth'

export { crewFor, type CrewEvidence }

export function useCrew(personId: string): CrewEvidence | null {
  const { rows } = useGrowthSource()
  return useMemo(() => (rows && personId ? crewFor(rows, personId) : null), [rows, personId])
}

export function setEmployment(company: Company, personId: string, employment: Card['employment']) {
  const { state, problem, directory, bots } = company
  const bot = bots.find((b) => b.id === personId && b.hostId === 'local')
  if (!bot || state !== 'ready' || problem) {
    throw new Error('请重新核对本机员工名册。')
  }
  const card = cardOf(directory, bot)
  commitDirectory(directory, saveCard(directory, bots, { ...card, employment }))
}

export async function recordReuse(source: Delivery, target: Delivery, change: string | null) {
  if (source.adopted == null || target.adopted == null) {
    throw new Error('请先核对两版实际采用记录。')
  }
  const previous = target.reuse?.find((u) => u.sourceId === source.id && u.revoked === null)
  return updateDesk({
    action: 'reuse',
    id: target.id,
    sourceId: source.id,
    sourceAdopted: source.adopted,
    targetAdopted: target.adopted,
    previous: previous?.id ?? null,
    change
  })
}
