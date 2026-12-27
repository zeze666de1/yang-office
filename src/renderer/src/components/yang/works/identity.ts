import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { normalized } from '../../../../../shared/yang-company/directory'
import type { Company } from '../company/roster'
import type { WorkOrder } from './model'

export function staffLabel(company: Company, id?: string) {
  const person = company.people.find((p) => p.id === id)
  if (!person) {
    return undefined
  }
  const native = person.nativeName || person.name
  const label =
    normalized(native) === normalized(person.name) ? person.name : `${person.name}（${native}）`
  const duplicates = company.people.filter(
    (p) =>
      normalized(p.name) === normalized(person.name) &&
      normalized(p.nativeName || p.name) === normalized(native)
  )
  if (duplicates.length < 2) {
    return label
  }
  const code = englishTextHash(person.id)
  const short = duplicates.some(
    (p) => p.id !== id && englishTextHash(p.id).slice(0, 5) === code.slice(0, 5)
  )
    ? code
    : code.slice(0, 5)
  return `${label} · ${short}`
}

export function orderTitle(order: WorkOrder, company: Company) {
  const title = order.target.label
  const person = staffLabel(company, order.target.botId)
  return !person || title.includes(person) ? title : `${title} · ${person}`
}
