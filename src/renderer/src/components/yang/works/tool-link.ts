import { botGroupRoom, findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Company } from '../company/roster'
import {
  commitSpace,
  currentSpace,
  liveLayout,
  previewSpace,
  roomFor,
  seatAssignments,
  undoSpace,
  type Space,
  type SpaceEdit,
  type ToolLink
} from '../space'
import { pieceAction } from '../space/action'
import { activePin } from '../workshop/facility'
import type { WorkshopItem } from '../workshop/history'
import type { WorkshopRequest } from '../workshop/improvement'
import type { Setting } from '../workshop/preferences'
import { handoff } from './dispatch'
import type { WorkOrder, WorkTarget } from './model'
import { requireCurrent } from './orders'
import { placeMembers, workPlaces } from './seating'
import { findPiece, sameTool } from './site'
import { installationAt, recordWithdrawal, reviseWork } from './store'

function channel(company: Company, projectId: string, owner: string, sessionId?: string) {
  const route = findBotGroupRoom(company.groups, projectId)
  const project = route && projectOf(company.directory, route.group)
  const seat =
    route && botGroupRoom(route.group, route.threadId).members.find((m) => m.botId === owner)
  if (
    !route ||
    !seat ||
    !project ||
    project.archivedAt ||
    route.group.hostId !== 'local' ||
    isReleased(project, route.group, owner) ||
    (sessionId && seat.sessionId !== sessionId)
  ) {
    throw new Error('原工具所在的工作群、使用人或会话已变化，请回原工具核对。')
  }
  return { ...route, sessionId: seat.sessionId }
}

export function toolRequest(company: Company, tool: WorkshopRequest, label: string) {
  const { itemId, station, personId, room: projectId, operationId } = tool
  const origin = projectId ? channel(company, projectId, personId, tool.sessionId) : undefined
  const space = currentSpace()
  const rooms = workPlaces(company, space).filter((p) => p.seats.includes(personId))
  const department =
    company.people.find((p) => p.id === personId)?.profile.departmentId ?? undefined
  const place =
    rooms.find((p) => !p.projectId && p.departmentId === department) ??
    rooms.find((p) => projectId && p.projectId === projectId)
  const chair =
    place && seatAssignments(place, place.seats, space, placeMembers(place, company)).get(personId)
  const desk = place && roomFor(place, space).pieces.find((p) => p.instanceId === chair?.parentId)
  const target: WorkTarget = {
    kind: 'tool',
    id: itemId,
    station,
    botId: personId,
    label,
    projectId,
    departmentId: department,
    sessionId: origin?.sessionId,
    toolOperationId: operationId,
    roomId: place?.id,
    roomKey: place?.key,
    instanceId: desk?.instanceId,
    kindId: desk?.kindId,
    slotId: chair?.instanceId,
    version: String(space.revision)
  }
  const source =
    tool.proposed && operationId && origin
      ? { botId: personId, operationId, groupId: origin.group.id, threadId: origin.threadId }
      : undefined
  return { target, source }
}

export { trialFile, verifiedUse } from './wiring-evidence'
export { handoff }

export function toolSite(
  order: WorkOrder,
  company: Company,
  items: readonly WorkshopItem[],
  settings: readonly Setting[],
  space: Space
) {
  const { target } = order
  const owner = target.botId
  if (
    target.kind !== 'tool' ||
    !target.station ||
    !owner ||
    !target.instanceId ||
    !company.people.some((p) => p.id === owner && p.seated) ||
    !company.bots.some((b) => b.id === owner && !b.paused)
  ) {
    throw new Error('暂时找不到本人原桌，请核对工位。')
  }
  if (target.projectId) {
    channel(company, target.projectId, owner, target.sessionId)
  }
  const pins = settings.filter((p) => p.id === target.id && p.station === target.station)
  const selected = activePin(pins, items, owner)
  if (!selected || (selected.tool.personId && selected.tool.personId !== owner)) {
    throw new Error('工具未摆到本人工位，或当前不可用。请先到原工具核对启用与授权。')
  }
  const { pin, tool } = selected
  if (pin.projectId !== target.projectId) {
    throw new Error(
      target.projectId
        ? '快捷项与原桌的项目不一致。请在装备间选回原群或话题，打开「换工位外观和动作」，核对名称后点「同时改绑到」。'
        : '这张改进单没有关联项目，快捷项已指定项目。请从该项目重新提出改进。'
    )
  }
  const here = findPiece(space, target)
  const room = workPlaces(company, space).find((p) => p.id === here?.room.id)
  if (
    !room ||
    !here ||
    !room.seats.includes(owner) ||
    here.piece.kindId !== target.kindId ||
    (room.projectId && room.projectId !== target.projectId)
  ) {
    throw new Error('这张原桌已收起、换人或跨了项目，请核对现场。')
  }
  const assigned = seatAssignments(room, room.seats, space, placeMembers(room, company))
  const chair = assigned.get(owner)
  if (
    !chair ||
    chair.instanceId !== target.slotId ||
    chair.parentId !== here.piece.instanceId ||
    chair.tool
  ) {
    throw new Error('原椅已移位、换人或另有工具，请核对座位。')
  }
  const link: ToolLink = {
    personId: owner,
    itemId: pin.id,
    station: pin.station,
    projectId: pin.projectId
  }
  const layout = liveLayout(room, space)
  const ids = [here.piece.instanceId, chair.instanceId]
  if (!layout || ids.some((id) => !layout.visits.has(id))) {
    throw new Error('这组工位尚不可达，请核对通道。')
  }
  const connected =
    sameTool(here.piece.tool, link) &&
    ids.every((id) => {
      const action = pieceAction(layout, id, assigned, company, settings, room.projectId)
      return (
        action?.kind === 'tool' &&
        action.target.itemId === tool.id &&
        action.station === tool.station &&
        action.target.personId === owner &&
        action.target.projectId === (room.projectId ?? pin.projectId)
      )
    })
  return { room, link, ids, pin, tool, connected, assigned, current: here.piece.tool }
}

export function previewTool(
  order: WorkOrder,
  company: Company,
  items: readonly WorkshopItem[],
  settings: readonly Setting[]
) {
  const before = currentSpace()
  const base = toolSite(order, company, items, settings, before)
  if (!handoff(order) || order.installation || base.current) {
    throw new Error(base.current ? '原桌已有接线，请勿覆盖。' : '请核对本版批准和工务回帖。')
  }
  const edit: SpaceEdit = {
    type: 'bind',
    room: base.room,
    instanceId: base.ids[0],
    tool: base.link
  }
  const result = previewSpace(edit, before)
  if (!result.ok) {
    throw new Error(result.error)
  }
  const checked = toolSite(order, company, items, settings, result.space)
  if (
    !checked.connected ||
    [...base.assigned].some(
      ([id, seat]) => checked.assigned.get(id)?.instanceId !== seat.instanceId
    )
  ) {
    throw new Error('新入口与本人或原座位不符，保留原桌。')
  }
  return { edit, before, link: base.link, name: base.tool.title, room: base.room.title }
}

function commitLink(edit: SpaceEdit, before: Space, save: () => WorkOrder) {
  const result = commitSpace(edit, before)
  if (!result.ok) {
    throw new Error(result.error)
  }
  try {
    return save()
  } catch (error) {
    if (currentSpace() !== result.space || !undoSpace().ok) {
      throw new Error('桌面接线已变，工单记录没能同步，请核对原桌。')
    }
    throw error
  }
}

export function connectTool(
  order: WorkOrder,
  preview: ReturnType<typeof previewTool>,
  company: Company,
  items: readonly WorkshopItem[],
  settings: readonly Setting[]
) {
  requireCurrent(order)
  const plan = previewTool(order, company, items, settings)
  if (
    plan.before !== preview.before ||
    !sameTool(preview.link, plan.link) ||
    plan.edit.instanceId !== preview.edit.instanceId
  ) {
    throw new Error('工具或现场已变，请重新核对接线。')
  }
  return commitLink(plan.edit, plan.before, () => {
    const space = currentSpace()
    const site = toolSite(order, company, items, settings, space)
    if (!site.connected) {
      throw new Error('原桌没能接回本人工具，保留原布局。')
    }
    return reviseWork(order, {
      status: 'installed',
      installation: {
        kind: 'tool',
        revision: order.revision,
        roomId: site.room.id,
        roomKey: site.room.key,
        instanceIds: site.ids,
        personId: plan.link.personId,
        tool: plan.link,
        saved: space.revision,
        at: Date.now()
      }
    })
  })
}

export function disconnectTool(order: WorkOrder, revision = order.revision) {
  requireCurrent(order)
  const before = currentSpace()
  const saved = installationAt(order, revision)
  const here = findPiece(before, order.target)
  if (
    !here ||
    saved?.kind !== 'tool' ||
    !sameTool(here.piece.tool, saved.tool) ||
    saved.instanceIds[0] !== here.piece.instanceId
  ) {
    throw new Error('这处接线已经变过，未撤下其他工具。')
  }
  return commitLink(
    { type: 'bind', room: here.room, instanceId: here.piece.instanceId },
    before,
    () => {
      const item = findPiece(currentSpace(), order.target)?.piece
      if (!item || item.tool) {
        throw new Error('未核对到本单接线已撤下。')
      }
      return recordWithdrawal(order, revision)
    }
  )
}
