import type { Delivery, DeliveryReuse } from './yang-deliveries'

// Callers outside the owner's evidence view only get pointers, never notes, paths or chat text.
export type CrewEdition = Pick<Delivery, 'id' | 'person' | 'room' | 'operation' | 'recorded'> & {
  adopted: number
}
export type CrewUse = {
  id: string
  source: CrewEdition
  target: CrewEdition
  recorded: number
}
export type CrewTrace = {
  id: string
  sourceId: string
  targetId: string
  status: 'withdrawn' | 'copy' | 'unverified'
  at: number
}
export type CrewEvidence = {
  personId: string
  retained: number
  adopted: CrewEdition[]
  taught: CrewUse[]
  learned: CrewUse[]
  repeated: CrewUse[]
  history: CrewTrace[]
}

export function canReuse(source: Delivery, target: Delivery) {
  return (
    source.adopted != null &&
    target.adopted != null &&
    source.id !== target.id &&
    !target.operation.includes('#review-') &&
    source.operation.split('#', 1)[0] !== target.operation.split('#', 1)[0] &&
    source.adopted < target.recorded &&
    target.recorded <= target.adopted
  )
}

export function currentUse(source: Delivery, target: Delivery, use: DeliveryReuse) {
  return (
    use.revoked === null &&
    use.sourceId === source.id &&
    use.sourceAdopted === source.adopted &&
    use.targetAdopted === target.adopted &&
    !!use.change.trim() &&
    source.integrity === 'verified' &&
    target.integrity === 'verified' &&
    !!source.sha256 &&
    !!target.sha256 &&
    source.sha256 !== target.sha256 &&
    canReuse(source, target)
  )
}

export function crewFor(rows: readonly Delivery[], personId: string): CrewEvidence {
  const evidence: CrewEvidence = {
    personId,
    retained: 0,
    adopted: [],
    taught: [],
    learned: [],
    repeated: [],
    history: []
  }
  const editions = new Map<string, CrewEdition>()
  const originals = new Map(rows.map((row) => [row.id, row]))
  for (const { id, room, operation, person, recorded, adopted } of rows) {
    if (person === personId) {
      evidence.retained++
    }
    if (adopted == null) {
      continue
    }
    const edition = { id, room, operation, person, recorded, adopted }
    editions.set(id, edition)
    if (person === personId) {
      evidence.adopted.push(edition)
    }
  }
  evidence.adopted.sort((a, b) => b.adopted - a.adopted)
  for (const row of rows) {
    const target = editions.get(row.id)
    for (const use of row.reuse ?? []) {
      const original = originals.get(use.sourceId)
      if (!original || (original.person !== personId && row.person !== personId)) {
        continue
      }
      const source = editions.get(use.sourceId)
      if (!source || !target || !currentUse(original, row, use)) {
        const copy =
          row.integrity === 'verified' &&
          original.integrity === 'verified' &&
          row.sha256 === original.sha256
        evidence.history.push({
          id: use.id,
          sourceId: original.id,
          targetId: row.id,
          status: use.revoked !== null ? 'withdrawn' : copy ? 'copy' : 'unverified',
          at: use.revoked ?? use.recorded
        })
        continue
      }
      const link = { id: use.id, source, target, recorded: use.recorded }
      if (source.person === personId) {
        const uses = target.person === personId ? evidence.repeated : evidence.taught
        uses.push(link)
      } else if (target.person === personId) {
        evidence.learned.push(link)
      }
    }
  }
  for (const uses of [evidence.repeated, evidence.taught, evidence.learned]) {
    uses.sort((a, b) => b.target.adopted - a.target.adopted)
  }
  evidence.history.sort((a, b) => b.at - a.at)
  return evidence
}
