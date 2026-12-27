import { hint } from '../company/elements'
import { RoomLayers } from '../rooms/RoomLayers'
import { roomFor } from '../space'
import { canBuild, productionOf } from './dispatch'
import type { WorkOrder } from './model'
import type { Proposal } from './site'

export function missing(order: WorkOrder) {
  if (!canBuild(order)) {
    return '先看总经理对这版的决定。'
  }
  const receipts = order.receipts
  if (!receipts.some((r) => r.role === 'design' && r.action === 'deliver')) {
    return '等设计确认桌椅型号。'
  }
  if (
    !receipts.some((r) => r.role === 'production' && r.action === 'deliver' && r.deliveryIds.length)
  ) {
    return '等生产把这套桌椅的配件清单交到原话题。'
  }
  if (productionOf(order)) {
    return '分工已回，预摆时核对生产原件。'
  }
  if (order.continuation) {
    return '请核对续办帖的本人回复。原单和留版仍在，未确认接手前不能预摆。'
  }
  if (receipts.at(-1)?.role === 'engineering' && receipts.at(-1)?.action === 'blocked') {
    return '工务跟进中断。请核对原群回执，原件和现场未动。'
  }
  return '等工务接手，请在原话题核实分工。'
}

export function SitePreview({ plan }: { plan: Proposal }) {
  const finish = roomFor(plan.room, plan.space)
  const seat = finish.pieces.find((p) => p.instanceId === plan.seatId)
  return (
    <figure className="space-y-1">
      <div className="relative isolate aspect-[3/2] w-full max-w-md overflow-hidden rounded-md border">
        <RoomLayers roomKey={plan.room.key} roomId={plan.room.id} finish={finish} />
        {seat && (
          <span
            className="absolute size-6 -translate-x-1/2 -translate-y-full rounded-full border-2 border-primary bg-background/30"
            style={{ left: `${seat.x}%`, top: `${seat.y}%`, zIndex: 10001 }}
          />
        )}
      </div>
      <figcaption className={hint}>
        {plan.kind === 'desk' ? '新增一桌一椅' : '借用现有空位'} · 已核对通路和原有座位，尚未保存。
      </figcaption>
    </figure>
  )
}
