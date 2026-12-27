import type { Space } from '../space/types'
import type { WorkOrder, WorkReceipt } from '../works/model'
import { locateInstalled } from '../works/site'
import { productionOf } from '../works/dispatch'

export type CrewWork = {
  orderId: string
  revision: number
  room: string
  checkedAt: number
  actions: WorkReceipt['action'][]
  deliveries: string[]
  instances: { roomId: string; instanceId: string; personId?: string }[]
  operations: string[]
  postId: string
  historical: boolean
}

// The requester, the person wearing an item and the people who built it may all differ.
export function crewWorkFor(
  orders: readonly WorkOrder[],
  space: Space,
  personId: string
): CrewWork[] {
  const completed: CrewWork[] = []
  for (const order of orders) {
    for (const rev of [order, ...order.history]) {
      const { posted, checked, installation } = rev
      if (
        (rev.status !== 'complete' && rev.status !== 'restored') ||
        !posted ||
        !checked ||
        !installation ||
        checked.at < installation.at ||
        installation.revision !== rev.revision
      ) {
        continue
      }
      if (installation.kind === 'desk') {
        const production = productionOf({ ...order, ...rev })
        if (
          !installation.deliveryId ||
          !production?.deliveryIds.includes(installation.deliveryId)
        ) {
          continue
        }
      }
      const receipts = rev.receipts.filter(
        (receipt) =>
          receipt.botId === personId &&
          receipt.revision === rev.revision &&
          !!receipt.sessionId &&
          receipt.sequence !== undefined &&
          receipt.sequence >= posted.sequence &&
          ['deliver', 'build', 'test', 'approve'].includes(receipt.action)
      )
      if (!receipts.length) {
        continue
      }
      const historical = rev !== order || rev.status === 'restored'
      const instances: CrewWork['instances'] = []
      if (!historical) {
        const seat = installation.kind === 'desk' || installation.kind === 'borrow'
        const site = seat ? locateInstalled(installation, space) : undefined
        for (const room of space.rooms) {
          if (seat && room.id !== site?.room.id) {
            continue
          }
          for (const piece of room.pieces) {
            if (
              installation.instanceIds.includes(piece.instanceId) &&
              (piece.origin?.orderId === order.id || installation.kind === 'borrow')
            ) {
              instances.push({
                roomId: room.id,
                instanceId: piece.instanceId,
                personId: site?.seatId === piece.instanceId ? site.personId : undefined
              })
            }
          }
        }
      }
      completed.push({
        orderId: order.id,
        revision: rev.revision,
        room: posted.threadId ?? posted.groupId,
        postId: posted.postId,
        operations: [...new Set(receipts.map((r) => r.operationId))],
        checkedAt: checked.at,
        actions: [...new Set(receipts.map((r) => r.action))],
        deliveries: [...new Set(receipts.flatMap((r) => r.deliveryIds))],
        instances,
        historical
      })
    }
  }
  return completed.sort((a, b) => b.checkedAt - a.checkedAt)
}
