import { applyLook, lookOptions, readLook } from '../expressions/looks'
import { currentSpace, commitSpace, findPlacement, roomFor, seatAssignments } from '../space'
import { table } from '../space/geometry'
import { workPlaces } from '../works/seating'
import { missingSeatAction, orderOpen } from './seat-request'
import { visitColleague } from './visits'
import {
  freeForLeisure,
  wearWindow,
  type LeisureAction,
  type LeisureProvider
} from './leisure-actions'

export const pastimes: LeisureProvider = (context) => {
  const { person, growth, company } = context
  const actions: LeisureAction[] = []
  const self = person.id
  const look = readLook(self)
  for (const slot of ['hair', 'coat'] as const) {
    if (person.temporary || look.manual.includes(slot)) {
      continue
    }
    const options = lookOptions(self, slot).filter((part) => part.id !== 'original')
    for (const part of wearWindow(context, options, 3)) {
      actions.push({
        kind: 'wear',
        id: `${slot}.${part.id}`,
        label: `${slot === 'hair' ? '换个发型' : '换件衣服'} · ${part.label}`,
        apply: ({ active }) => {
          if (!active()) {
            return
          }
          const result = applyLook(self, slot, part.id, look.version, true)
          return result && `已换上${part.label} · ${result.version}`
        }
      })
    }
  }
  const colleagues = [...growth.values()].filter((p) => p.id !== self && freeForLeisure(p))
  const before = context.site?.space ?? currentSpace()
  const places = context.site?.places ?? workPlaces(company, before)
  const shortage = missingSeatAction(context, places, before)
  if (shortage) {
    actions.push(shortage)
  }
  const home = (id: string) => places.find((place) => !place.projectId && place.seats.includes(id))
  for (const [index, peer] of colleagues
    .filter((p) => p.departmentId && p.departmentId !== person.departmentId)
    .slice(0, 3)
    .entries()) {
    const room = home(peer.id)?.id
    if (!room || room === home(self)?.id) {
      continue
    }
    const known = person.partners.some((p) => p.id === peer.id)
    actions.push({
      kind: 'visit',
      id: `${room}/${peer.id}`,
      peerId: peer.id,
      label: `${known ? '去老搭档的办公室串门' : '拜访另一部门的新朋友'} ${index + 1}`,
      apply: ({ active }) => {
        if (active()) {
          visitColleague(self, peer.id, room)
          return '去同事的办公室坐两分钟'
        }
        return undefined
      }
    })
  }
  const place = home(self)
  const room = place && roomFor(place, before)
  const seat = place && seatAssignments(place, place.seats, before).get(self)
  const desk = room?.pieces.find((p) => table(p) && p.instanceId === seat?.parentId)
  const director =
    person.position === 'director' &&
    person.departmentId &&
    place?.departmentId === person.departmentId
  if (room && (desk || director)) {
    for (const kind of ['lamp', 'plant']) {
      if ((kind === 'lamp' && !desk) || (kind === 'plant' && !director)) {
        continue
      }
      if (
        room.pieces.some(
          (p) => p.kindId === kind && (kind === 'plant' || p.parentId === desk?.instanceId)
        )
      ) {
        continue
      }
      const piece = findPlacement(room, kind, before, desk ? [desk.x, desk.y] : undefined)
      if (
        !piece ||
        (piece.parentId && piece.parentId !== desk?.instanceId) ||
        (kind === 'lamp' && piece.parentId !== desk?.instanceId)
      ) {
        continue
      }
      actions.push({
        kind: 'place',
        id: `${room.id}/${kind}/${before.revision}/${desk?.instanceId ?? ''}`,
        label: kind === 'lamp' ? '在自己的桌上摆一盏灯' : '给本部门添一盆绿植',
        apply: ({ id, active }) => {
          if (!active() || currentSpace().revision !== before.revision) {
            return
          }
          const result = commitSpace(
            {
              type: 'put',
              room: { id: room.id, key: room.key },
              piece: { ...piece, origin: { orderId: id, ownerId: self, costId: id } }
            },
            before
          )
          if (
            result.ok &&
            currentSpace().rooms.some(
              (r) => r.id === room.id && r.pieces.some((p) => p.instanceId === piece.instanceId)
            )
          ) {
            return `已摆放 · ${piece.instanceId}`
          }
          return undefined
        }
      })
    }
  }
  for (const kind of ['design', 'produce'] as const) {
    const department = kind === 'design' ? 'design' : 'production'
    const peer =
      colleagues.find((p) => p.departmentId === department && p.position === 'director') ??
      colleagues.find((p) => p.departmentId === department)
    if (!peer) {
      continue
    }
    const design = kind === 'design'
    const label = design ? '请设计同事为我的外套设计专属袖章' : '请制作同事为我的工位制作专属名牌'
    if (!design && !desk) {
      continue
    }
    const version = design ? look.version : String(before.revision)
    const exists = context.orders.some((order) => {
      const { target } = order
      if (
        order.intent !== 'make' ||
        target.botId !== self ||
        (target.version !== version && !orderOpen(order))
      ) {
        return false
      }
      return design
        ? target.kind === 'appearance' && target.id === self && target.part === 'coat'
        : target.kind === 'furniture' &&
            target.roomId === room?.id &&
            target.id === desk?.instanceId
    })
    if (exists) {
      continue
    }
    actions.push({
      kind,
      id: design ? `badge/${look.version}` : `plate/${desk?.instanceId}/${before.revision}`,
      peerId: peer.id,
      label,
      apply: async ({ id, reason, active }) => {
        const { submitWorksRequest } = await import('../works')
        if (
          !active() ||
          (design
            ? readLook(self).version !== look.version
            : currentSpace().revision !== before.revision)
        ) {
          return
        }
        const order = submitWorksRequest({
          target: design
            ? {
                kind: 'appearance',
                id: self,
                botId: self,
                label: `${person.name}的外套`,
                part: 'coat',
                version: look.version
              }
            : {
                kind: 'furniture',
                id: desk!.instanceId,
                botId: self,
                label: `${person.name}的办公桌`,
                roomId: room?.id,
                instanceId: desk!.instanceId,
                slotId: seat?.instanceId,
                version: String(before.revision),
                x: desk?.x,
                y: desk?.y
              },
          intent: 'make',
          scope: 'part',
          description: [label, reason, `希望由${peer.name}协助`].join('。'),
          source: { botId: self, operationId: id }
        })
        return `工务申请 · ${order.id}`
      }
    })
  }
  return actions
}
