import type { Place } from '../building/places'
import { currentSpace, roomFor, seatInventory, type Space } from '../space'
import { submitWorksRequest, type WorkOrder } from '../works'
import { staffLabel } from '../works/identity'
import { seatRequest, workPlaces } from '../works/seating'
import type { LeisureOffer, LeisureRun } from '../../../../../shared/yang-engines/leisure'
import { freeForLeisure, type LeisureAction, type LeisureContext } from './leisure-actions'

export function leisureSite(company: LeisureContext['company']): LeisureContext['site'] {
  try {
    const space = currentSpace()
    return { space, places: workPlaces(company, space) }
  } catch {
    return undefined
  }
}

export const orderOpen = (order: WorkOrder) =>
  !['restored', 'declined', 'complete'].includes(order.status)

function seatFor(order: WorkOrder, room: string, id: string) {
  return order.intent === 'expand' && order.target.roomId === room && order.target.botId === id
}

export function departmentFacts(context: LeisureContext): LeisureOffer['department'] {
  const { person, site, growth, orders } = context
  if (!site || !person.departmentId) {
    return undefined
  }
  const room = site.places.find(
    (p) => !p.projectId && p.departmentId === person.departmentId && p.seats.includes(person.id)
  )
  if (!room) {
    return undefined
  }
  const { assigned, free } = seatInventory(room, room.seats, site.space)
  const desks = new Set(
    roomFor(room, site.space)
      .pieces.filter((p) => p.kindId === 'desk')
      .map((p) => p.instanceId)
  )
  const paired = [...assigned.values(), ...free].filter((p) => p.parentId && desks.has(p.parentId))
  const missing = room.seats.filter((id) => !assigned.has(id))
  let busy = 0
  let idle = 0
  for (const id of room.seats) {
    const member = growth.get(id)
    if (!member?.seated) {
      continue
    }
    if (member.status === 'working' || member.status === 'monitoring') {
      busy++
    } else if (freeForLeisure(member)) {
      idle++
    }
  }
  return {
    people: room.seats.length,
    paired: paired.length,
    free: free.length,
    busy,
    idle,
    unassigned: missing.length,
    requested: missing.filter((id) => orders.some((o) => seatFor(o, room.id, id) && orderOpen(o)))
      .length
  }
}

export function lastActivity(
  id: string,
  runs: readonly LeisureRun[],
  orders: readonly WorkOrder[]
): LeisureOffer['previous'] {
  const run = runs.find((r) => r.botId === id && (r.status === 'applied' || r.status === 'rest'))
  if (run?.status === 'rest') {
    return { kind: 'rest', outcome: 'applied' }
  }
  if (!run?.choice) {
    return undefined
  }
  const { kind } = run.choice
  if (kind === 'wear' || kind === 'visit' || kind === 'place') {
    return { kind, outcome: 'applied' }
  }
  const matches = orders.filter((o) => o.source?.botId === id && o.source.operationId === run.id)
  if (matches.length !== 1) {
    return { kind, outcome: 'unknown' }
  }
  const { status } = matches[0]
  if (
    status === 'draft' ||
    status === 'blocked' ||
    status === 'complete' ||
    status === 'declined' ||
    status === 'restored'
  ) {
    return { kind, outcome: status }
  }
  return { kind, outcome: 'pending' }
}

// Keep people's names in the local work order. The model sees only the shortage.
export function missingSeatAction(
  { company, person, orders }: LeisureContext,
  places: readonly Place[],
  space: Space
): LeisureAction | undefined {
  const department = person.departmentId
  const manager = company.people.find((p) => p.id === person.id && p.seated)
  if (
    !department ||
    person.temporary ||
    person.position !== 'director' ||
    manager?.profile.position !== 'director' ||
    manager.profile.departmentId !== department
  ) {
    return
  }
  for (const place of places) {
    if (place.projectId || place.departmentId !== department || !place.seats.length) {
      continue
    }
    const { assigned } = seatInventory(place, place.seats, space)
    const id = place.seats.find(
      (candidate) =>
        !assigned.has(candidate) &&
        company.bots.some((b) => b.id === candidate && !b.paused) &&
        company.people.some(
          (p) => p.id === candidate && p.seated && p.profile.departmentId === department
        ) &&
        !orders.some(
          (o) =>
            seatFor(o, place.id, candidate) &&
            (o.target.version === String(space.revision) || orderOpen(o))
        )
    )
    if (!id) {
      continue
    }
    const target = seatRequest(place, id, company, space)
    const who = staffLabel(company, id)
    const proposer = staffLabel(company, person.id)
    return {
      kind: 'seat',
      id: `seat/${target.id}/${space.revision}`,
      peerId: id,
      label: '为本部门缺座的同事申请工位',
      apply: ({ id: operationId, reason, active }) => {
        if (!active() || currentSpace().revision !== space.revision) {
          return
        }
        const order = submitWorksRequest({
          intent: 'expand',
          target,
          description: `${proposer}提议为${who}安排工位，先借空座，没有再补一套桌椅。${reason}`,
          source: { botId: person.id, operationId }
        })
        return `工务申请 · ${order.id}`
      }
    }
  }
  return undefined
}
