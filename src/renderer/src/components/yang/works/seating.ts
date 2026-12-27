import type { Delivery } from '../../../../../shared/yang-deliveries'
import { spaces, type Place } from '../building/places'
import { updateDesk } from '../chat/inbox-store'
import type { Company } from '../company/roster'
import { currentSpace, layoutFor, seatAssignments, type DeskPattern, type Space } from '../space'
import { pieceAction } from '../space/action'
import type { Setting } from '../workshop/preferences'
import { canBuild, deskKit, productionOf } from './dispatch'
import type { WorkOrder, WorkTarget } from './model'
import { findPiece, locateInstalled, seatProposal } from './site'
import { reviseWork } from './store'
import { staffLabel } from './identity'

export function workPlaces(company: Company, space: Space) {
  return spaces(
    company,
    company.people
      .filter((p) => p.seated)
      .map((p) => ({
        id: p.id,
        name: p.name,
        department: p.department,
        projectIds: p.projectIds,
        departmentId: p.profile.departmentId,
        employment: p.profile.employment,
        position: p.profile.position
      })),
    space
  )
}

// A move keeps the commissioned instance and the original room revision.
export function workLocation(order: WorkOrder, company: Company, space: Space) {
  const { installation, target } = order
  const installed =
    installation && order.status !== 'restored' ? locateInstalled(installation, space) : undefined
  const physical =
    !!target.instanceId &&
    !!target.kindId &&
    (target.kind === 'furniture' || target.kind === 'seat' || target.kind === 'software')
  const found = findPiece(space, target)
  const piece = physical && found?.piece.kindId !== target.kindId ? undefined : found
  const location = installed?.room.id ?? piece?.room.id ?? (physical ? undefined : target.roomId)
  const places = location || target.roomId ? workPlaces(company, space) : []
  const room = places.find((p) => p.id === location)
  let roomTitle = room?.title
  if (physical && target.roomId && location !== target.roomId) {
    const original = places.find((p) => p.id === target.roomId)
    const now = piece ? `现址 ${roomTitle ?? '待核对'}` : '原件位置待核对'
    roomTitle = `${now} · 提需时 ${original?.title ?? '原房间'}`
  }
  return { installed, piece, physical, location, room, roomTitle }
}

export function placeMembers(place: Place, company: Company) {
  return place.projectId
    ? company.groups.find((group) => group.id === place.projectId)?.members
    : undefined
}

export function seatVacancies(company: Company, space: Space, borrowFrom?: string) {
  const borrowing = borrowFrom !== undefined
  return workPlaces(company, space).flatMap((place) => {
    if (place.id === borrowFrom || !place.seats.length) {
      return []
    }
    const members = placeMembers(place, company)
    const assigned = seatAssignments(place, place.seats, space, members)
    const department = borrowing
      ? company.directory.departments.find((d) => d.id === place.departmentId)
      : undefined
    const name = department?.name !== place.title && department?.name
    return place.seats
      .filter((id) => {
        if (assigned.has(id)) {
          return false
        }
        if (!borrowing) {
          return true
        }
        if (!company.bots.some((bot) => bot.id === id && !bot.paused)) {
          return false
        }
        return place.projectId
          ? !!members?.find((member) => member.botId === id)?.sessionId
          : !!place.departmentId
      })
      .map((id) => ({
        place,
        id,
        key: JSON.stringify([place.id, id]),
        label: [name, place.title, staffLabel(company, id) ?? '同事'].filter(Boolean).join(' · ')
      }))
  })
}

export function seatRequest(
  place: Place,
  personId: string,
  company: Company,
  space: Space
): WorkTarget {
  const person = company.people.find((p) => p.id === personId && p.seated)
  const members = placeMembers(place, company)
  const sessionId = members?.find((m) => m.botId === personId)?.sessionId
  if (!person || !place.seats.includes(personId) || (place.projectId && !sessionId)) {
    throw new Error('这位同事已不在该房间，请核对整间名册。')
  }
  return {
    kind: 'seat',
    id: `${place.id}/${personId}`,
    roomId: place.id,
    roomKey: place.key,
    botId: personId,
    departmentId: place.departmentId,
    label: `${place.title} · ${staffLabel(company, personId)}的工位`,
    sessionId,
    projectId: place.projectId,
    groupId: place.projectId,
    version: String(space.revision)
  }
}

export function occupant(target: WorkTarget, company: Company, space: Space) {
  const place = workPlaces(company, space).find((p) => p.id === target.roomId)
  const id = target.botId
  if (
    !place ||
    !id ||
    !place.seats.includes(id) ||
    !company.bots.some((b) => b.id === id && !b.paused)
  ) {
    throw new Error('工位主人不在这个房间，请先核对部门或项目名册。')
  }
  const members = placeMembers(place, company)
  const sessionId = members?.find((m) => m.botId === id)?.sessionId
  if ((place.projectId && !sessionId) || (target.sessionId && sessionId !== target.sessionId)) {
    throw new Error('项目成员已离场或更换会话，请按新名册提需。')
  }
  return { place, id, members, sessionId }
}

export function previewSeat(order: WorkOrder, company: Company, pattern?: DeskPattern) {
  const space = currentSpace()
  const { place, id, members, sessionId } = occupant(order.target, company, space)
  const result = seatProposal(order, place, id, space, sessionId, place.seats, members, pattern)
  if (!result.ok) {
    throw new Error(result.error)
  }
  return result
}

export async function checkKit(
  order: WorkOrder,
  rows: readonly Delivery[],
  digest = order.continuation?.sha256
) {
  const posted = order.posted
  const production = productionOf(order)
  if (!posted || !production || !canBuild(order)) {
    throw new Error('还缺本版批准、设计选型、生产留版或工务接手。')
  }
  const room = posted.threadId ?? posted.groupId
  const kit = deskKit(order)
  for (const id of production.deliveryIds) {
    const file = rows.find((f) => f.id === id && f.room === room && /\.json$/i.test(f.filename))
    if (!file || file.bytes < 1 || file.bytes > 16384) {
      continue
    }
    const copies = await updateDesk({ action: 'preview', id, textInRoom: room })
    const json = copies.find(
      (f) =>
        f.id === id &&
        f.room === room &&
        f.integrity === 'verified' &&
        (!digest || f.sha256 === digest)
    )?.previewText
    if (!json) {
      continue
    }
    try {
      const data: unknown = JSON.parse(json)
      if (
        data &&
        typeof data === 'object' &&
        Object.keys(data).length === Object.keys(kit).length &&
        Object.entries(kit).every(([key, value]) => value && Reflect.get(data, key) === value)
      ) {
        return id
      }
    } catch {
      continue
    }
  }
  throw new Error('生产留版与本单版次、房间、使用人或现有桌椅不符，请生产同事核实原件。')
}

export function retestSeat(
  order: WorkOrder,
  company: Company,
  pins: readonly Setting[],
  note: string
) {
  const installed = order.installation
  const space = currentSpace()
  const site = installed && locateInstalled(installed, space)
  if (
    !site ||
    !installed ||
    order.status === 'restored' ||
    installed.revision !== order.revision ||
    (installed.kind !== 'borrow' &&
      (!installed.deliveryId || !productionOf(order)?.deliveryIds.includes(installed.deliveryId)))
  ) {
    throw new Error('这版工位或施工依据已变，未通过复试。')
  }
  const { place, members } = occupant({ ...order.target, roomId: site.room.id }, company, space)
  const seats = seatAssignments(place, place.seats, space, members)
  const layout = layoutFor(place, space)
  const chair = layout && pieceAction(layout, site.seatId, seats, company, pins, place.projectId)
  const desk = layout && pieceAction(layout, site.deskId, seats, company, pins, place.projectId)
  if (
    !layout?.visits.has(site.deskId) ||
    !layout.visits.has(site.seatId) ||
    seats.get(site.personId)?.instanceId !== site.seatId ||
    !chair ||
    !desk ||
    [chair, desk].some((action) =>
      action.kind === 'tool'
        ? action.target.personId !== site.personId
        : action.kind === 'original' || action.id !== site.personId
    )
  ) {
    throw new Error('工位暂时不能从原入口找到本人或工具，请回现场核实。')
  }
  if (!note.trim()) {
    throw new Error('请记录本人实际做过什么、结果如何。')
  }
  return reviseWork(order, {
    checked: { at: Date.now(), note: note.trim() },
    status: 'complete'
  })
}
