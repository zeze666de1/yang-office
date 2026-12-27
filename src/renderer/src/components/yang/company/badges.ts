import { normalized } from '../../../../../shared/yang-company/directory'

type Identity = { id: string; name: string; badgeNumber?: number }

// Use the full local roster before filtering by room, active seats or a search query.
// Keep the badge order used by the original pawns. A label is never a routing key.
export function badgeNumbers(people: Iterable<Identity>) {
  const groups = new Map<string, Set<string>>()
  for (const { id, name } of people) {
    const key = normalized(name)
    const ids = groups.get(key) ?? new Set<string>()
    ids.add(id)
    groups.set(key, ids)
  }
  const numbers = new Map<string, number>()
  for (const group of groups.values()) {
    if (group.size > 1) {
      const sorted = [...group].sort()
      sorted.forEach((id, index) => numbers.set(id, index + 1))
    }
  }
  return numbers
}

export function rosterBadges<T extends Identity>(people: readonly T[]): (T & Identity)[] {
  const numbers = badgeNumbers(people)
  return people.map((p) => ({ ...p, badgeNumber: numbers.get(p.id) ?? 0 }))
}

export function badgeName(person: Identity, number = person.badgeNumber) {
  return number ? `${person.name}·${number}` : person.name
}

// Keep a bot's native name in chat unless its office badge needs disambiguation.
export function chatBadge(people: readonly Identity[], bot: Identity) {
  const card = people.find((p) => p.id === bot.id)
  return card?.badgeNumber ? badgeName(card) : bot.name
}
