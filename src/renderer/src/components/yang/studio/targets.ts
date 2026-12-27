import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Fixture } from '../play/furniture'
import type { Piece, RoomRef } from '../space/types'
import type { WorkTarget } from '../works'

export function pieceTarget(
  room: RoomRef,
  piece: Piece,
  label: string,
  revision?: number
): WorkTarget {
  const seat = piece.kindId === 'chair' || piece.kindId.endsWith('-chair')
  return {
    kind: seat ? 'seat' : 'furniture',
    id: piece.instanceId,
    roomId: room.id,
    roomKey: room.key,
    instanceId: piece.instanceId,
    slotId: seat ? piece.instanceId : undefined,
    botId: piece.personId ?? piece.tool?.personId,
    kindId: piece.kindId,
    x: piece.x,
    y: piece.y,
    version: revision === undefined ? undefined : String(revision),
    label
  }
}

export function spotTarget(room: RoomRef, spot: Fixture, revision?: number): WorkTarget {
  if (spot.piece) {
    return pieceTarget(room, spot.piece, spot.label, revision)
  }
  const [x, y, w, h] = spot.zone
  const delivery = /^(wall|file|archive\/copy)\//.test(spot.id)
  const tool = spot.id.startsWith('tool/')
  const id =
    delivery || tool
      ? spot.id.replace(/^(wall|file|tool|archive\/copy)\//, '')
      : `${room.id}/${spot.id}`
  return {
    kind: delivery ? 'delivery' : tool ? 'tool' : 'furniture',
    id,
    label: spot.label,
    roomId: room.id,
    roomKey: room.key,
    x: x + w / 2,
    y: y + h,
    instanceId: delivery || tool ? undefined : id,
    version: delivery ? id : undefined
  }
}

export function deliveryTarget(row: Delivery): WorkTarget {
  return {
    kind: 'delivery',
    id: row.id,
    label: row.filename,
    botId: row.person,
    projectId: row.room,
    version: row.id
  }
}

export function deliverySource(target: WorkTarget, rows: readonly Delivery[]) {
  const saved = target.kind === 'delivery' ? rows.find((r) => r.id === target.id) : undefined
  const changed =
    !!saved &&
    ((!!target.projectId && saved.room !== target.projectId) ||
      (!!target.botId && saved.person !== target.botId) ||
      (!!target.version && saved.id !== target.version))
  const row = changed ? undefined : saved
  return { row, changed, artwork: row && /\.png$/i.test(row.filename) ? row : undefined }
}

export function sameTarget(a: WorkTarget, b: WorkTarget) {
  if (a.kind !== b.kind || a.part !== b.part) {
    return false
  }
  if (a.instanceId || b.instanceId) {
    return a.instanceId === b.instanceId
  }
  if (a.botId !== b.botId) {
    return false
  }
  return a.kind === 'appearance' && !!a.botId ? true : a.id === b.id
}

export function sameOriginal(a: WorkTarget, b: WorkTarget) {
  return sameTarget(a, b) && a.kindId === b.kindId && a.version === b.version
}
