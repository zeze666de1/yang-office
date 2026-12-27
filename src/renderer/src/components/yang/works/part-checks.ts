import type { Delivery } from '../../../../../shared/yang-deliveries'
import {
  assetTargetFor,
  compatible,
  type AssetLibrary,
  type AssetPart,
  type AssetTarget
} from '../assets'
import { updateDesk } from '../chat/inbox-store'
import type { Company } from '../company/roster'
import { readLook } from '../expressions/looks'
import { currentSpace, type Space } from '../space'
import { canBuild, requiresEngineer } from './dispatch'
import type { WorkOrder } from './model'
import { findPiece } from './site'

export function verifySource(order: WorkOrder, file: Delivery) {
  const room = order.posted?.threadId ?? order.posted?.groupId
  if (
    !room ||
    file.room !== room ||
    (requiresEngineer(order) && !canBuild(order)) ||
    !order.receipts.some(
      (r) =>
        r.action === 'deliver' &&
        r.revision === order.revision &&
        (r.role === 'production' || r.role === 'design' || r.role === 'engineering') &&
        r.deliveryIds.includes(file.id)
    )
  ) {
    throw new Error('交件与这一版的经办或批准不符，请在原话题核实。')
  }
}

export async function frozenPack(file: Delivery) {
  const copies = await updateDesk({ action: 'preview', id: file.id, textInRoom: file.room })
  const copy = copies.find((f) => f.id === file.id && f.room === file.room)
  if (
    !copy?.previewText ||
    copy.integrity !== 'verified' ||
    (file.sha256 && copy.sha256 !== file.sha256)
  ) {
    throw new Error('未核对到这份图样包的原件，请从成品柜核对留版。')
  }
  return new Blob([copy.previewText], { type: 'application/json' })
}

export function verifySite(order: WorkOrder, company: Company, space: Space) {
  const { target } = order
  const site = assetTargetFor(target)
  if (!site || space !== currentSpace()) {
    throw new Error('现场有变化，请重新试看。')
  }
  if ('botId' in site) {
    const version = readLook(site.botId).version
    if (
      !company.people.some((p) => p.id === site.botId && p.seated) ||
      (target.version && version !== target.version)
    ) {
      throw new Error('本人已离场或换装，保留现有穿搭。')
    }
    return { site, current: target.version ? order : { ...order, target: { ...target, version } } }
  } else if ('instanceId' in site) {
    const here = findPiece(space, target)
    if (!here || here.piece.instanceId !== site.instanceId || here.piece.kindId !== target.kindId) {
      throw new Error('指定物件已收起或变更，不替换其他同款。')
    }
    // A moved desk keeps its instance. Keep the original request intact and preview it in its live room.
    if (here.room.id !== site.roomId) {
      const moved = { ...target, roomId: here.room.id, roomKey: here.room.key }
      return { site: { ...site, roomId: here.room.id }, current: { ...order, target: moved } }
    }
  }
  return { site, current: order }
}

export function sourceFor(order: WorkOrder, file: Delivery) {
  return {
    originalId: order.target.instanceId ?? order.target.id,
    originalVersion: order.target.version,
    projectId: file.room,
    costId: order.source?.operationId ?? order.posted?.operationId,
    deliveryId: file.id
  }
}

export function availableParts(
  library: AssetLibrary,
  site: AssetTarget,
  parts: AssetPart[],
  slot?: string
) {
  const allowed = library.list(undefined, site)
  return parts.filter(
    (p) =>
      p.slot === slot &&
      compatible(site, p) &&
      allowed.some(
        (a) =>
          a.packId === p.packId &&
          a.version === p.version &&
          a.partId === p.partId &&
          a.sha256 === p.sha256
      )
  )
}
