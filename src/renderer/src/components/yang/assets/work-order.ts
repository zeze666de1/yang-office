import type { Installation, WorkOrder, WorkTarget } from '../works/model'
import { compatible, targetKey } from './bindings'
import type { AssetLibrary, AssetOrigin, AssetPart, AssetPreview, AssetTarget } from './types'

export function assetTargetFor(target: WorkTarget): AssetTarget | undefined {
  const { kind, roomId, instanceId, botId, part, kindId } = target
  if (roomId && instanceId && (kind === 'furniture' || kind === 'seat')) {
    return { roomId, instanceId, slot: kindId }
  }
  if (roomId && kind === 'room' && (part === 'wall' || part === 'floor')) {
    return { roomId, part }
  }
  if (botId && part && (kind === 'appearance' || kind === 'employee')) {
    return { botId, part }
  }
  return undefined
}

type Source = Pick<AssetOrigin, 'originalId' | 'originalVersion' | 'costId' | 'projectId'> & {
  deliveryId: string
}

function delivery(order: WorkOrder, source: Source) {
  const target = assetTargetFor(order.target)
  const receipt = order.receipts.find(
    (r) =>
      r.action === 'deliver' &&
      (r.role === 'design' || r.role === 'production' || r.role === 'engineering') &&
      r.deliveryIds.includes(source.deliveryId) &&
      r.revision === order.revision
  )
  if (!receipt || !target || !source.originalId || ('instanceId' in target && !target.slot)) {
    throw new Error('请核对这版工单的交付件和试装位置。')
  }
  const origin: AssetOrigin = {
    originalId: source.originalId,
    originalVersion: source.originalVersion ?? order.target.version,
    projectId: source.projectId ?? order.target.projectId,
    orderId: order.id,
    revision: order.revision,
    ownerId: receipt.botId,
    operationId: receipt.operationId,
    costId: source.costId,
    deliveryId: source.deliveryId
  }
  return { target, origin }
}

export async function registerWorkAsset(
  library: AssetLibrary,
  order: WorkOrder,
  file: Blob,
  source: Source
) {
  const { target, origin } = delivery(order, source)
  return library.register(file, target, origin)
}

export function previewWorkAsset(
  library: AssetLibrary,
  order: WorkOrder,
  item: AssetPart,
  source: Source
): AssetPreview {
  const { target, origin } = delivery(order, source)
  if (!compatible(target, item) || ('instanceId' in target && order.target.kindId !== item.slot)) {
    throw new Error('这件图样与原物的用途不符。')
  }
  return library.preview(target, item, origin)
}

/** The works owner checks approval, source bytes and live placement before confirming. */
export async function installWorkAsset(
  library: AssetLibrary,
  current: WorkOrder,
  preview: AssetPreview
): Promise<Installation> {
  const target = assetTargetFor(current.target)
  const { origin } = preview
  if (
    !target ||
    targetKey(target) !== targetKey(preview.target) ||
    origin.orderId !== current.id ||
    origin.revision !== current.revision ||
    !current.receipts.some(
      (r) =>
        r.action === 'deliver' &&
        r.operationId === origin.operationId &&
        r.botId === origin.ownerId &&
        r.revision === current.revision &&
        origin.deliveryId &&
        r.deliveryIds.includes(origin.deliveryId)
    )
  ) {
    throw new Error('工单、交付件或目标已变化，请按当前版本再试。')
  }
  const event = await library.adopt(preview)
  const frame = library.frame(target)
  if (frame?.state !== 'adopted' || frame.changeId !== event.id) {
    throw new Error('尚未读回这次安装。')
  }
  return {
    kind: 'asset',
    revision: current.revision,
    roomId: current.target.roomId,
    roomKey: current.target.roomKey,
    instanceIds: 'instanceId' in target ? [target.instanceId] : [],
    personId: 'botId' in target ? target.botId : undefined,
    assetId: event.id,
    part: 'part' in target ? target.part : event.ref.partId,
    version: event.ref.version,
    deliveryId: event.origin.deliveryId,
    saved: library.revision,
    at: event.at
  }
}
