import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import type { Company } from '../company/roster'
import { locateInstalled } from '../works/site'
import { getWorksProgress, installationAt } from '../works/store'
import { table } from './geometry'
import { currentSpace } from './store'
import type { Piece, RoomPlan } from './types'

// Read the room that commissioned this particular desk, never the occupant's latest project.
// Clicking the chair still opens the person. Ordinary desks have no installation record.
export function deskProject(
  plan: RoomPlan,
  deskId: string,
  personId: string,
  seat: Piece | undefined,
  company: Pick<Company, 'groupsLoaded' | 'groups'>
) {
  if (!plan.id.startsWith('dept/') || !company.groupsLoaded || seat?.parentId !== deskId) {
    return
  }
  const desk = plan.pieces.find((p) => p.instanceId === deskId)
  if (!desk || !table(desk) || desk.origin?.ownerId !== personId) {
    return
  }
  if (seat.origin?.orderId !== desk.origin.orderId || seat.origin.ownerId !== personId) {
    return
  }
  const space = currentSpace()
  if (!space.rooms.includes(plan)) {
    return
  }
  let order
  try {
    order = getWorksProgress(desk.origin.orderId)
  } catch {
    // The local work ledger may be unavailable. Keep the normal person action.
    return
  }
  if (
    !order ||
    order.intent !== 'expand' ||
    order.target.kind !== 'seat' ||
    order.target.roomId !== plan.id ||
    order.target.botId !== personId
  ) {
    return
  }
  // A later suggestion can change the current post without replacing the installed pair.
  const original = [order, ...order.history].find(
    (r) => r.installation?.kind === 'desk' && r.installation.instanceIds.includes(deskId)
  )
  if (!original?.posted) {
    return
  }
  const saved = installationAt(order, original.revision)
  const here = saved && locateInstalled(saved, space)
  if (
    here?.room.id !== plan.id ||
    here.deskId !== deskId ||
    here.seatId !== seat.instanceId ||
    here.personId !== personId
  ) {
    return
  }
  const { groupId, threadId } = original.posted
  const room = threadId ?? groupId
  const found = findBotGroupRoom(company.groups, room)
  return found && found.group.id === groupId && found.threadId === threadId ? room : undefined
}
