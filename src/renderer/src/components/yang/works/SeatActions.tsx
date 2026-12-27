import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { AssetLibrary } from '../assets'
import { updateDesk } from '../chat/inbox-store'
import { Field, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import { currentSpace, type Piece, type Space } from '../space'
import { useWorkshopSettings } from '../workshop/preferences'
import { canBuild, productionOf } from './dispatch'
import type { WorkOrder } from './model'
import { requireCurrent } from './orders'
import { currentSeatPattern } from './seat-reuse'
import { missing, SitePreview } from './SeatPreview'
import { checkKit, occupant, placeMembers, previewSeat, retestSeat, workPlaces } from './seating'
import { installSeat, locateInstalled, withdrawSeat, type Proposal } from './site'

type Props = {
  order: WorkOrder
  company: Company
  space: Space
  library: AssetLibrary | null
  deliveries: readonly Delivery[]
  existingSeat?: Piece
  installed?: ReturnType<typeof locateInstalled>
  kit?: Delivery
  vacant: boolean
  unavailable: boolean
  run: (operation: (signal: AbortSignal) => Promise<void> | void) => Promise<void>
  refresh: (signal: AbortSignal) => Promise<WorkOrder>
}

export function SeatActions({
  order,
  company,
  space,
  library,
  deliveries,
  existingSeat,
  installed,
  kit,
  vacant,
  unavailable,
  run,
  refresh
}: Props) {
  const pins = useWorkshopSettings()
  const [note, record] = useState('')
  const [trial, trySeat] = useState<{ plan: Proposal; deliveryId: string }>()
  const { target, posted, installation } = order
  const proposal = trial?.plan.before === space && canBuild(order) ? trial : undefined
  async function prepare(signal: AbortSignal) {
    trySeat(undefined)
    const latest = await refresh(signal)
    const deliveryId = await checkKit(latest, deliveries)
    if (latest.seatReuse) {
      await library?.ready()
    }
    requireCurrent(latest, signal)
    const pattern = currentSeatPattern(latest, company, currentSpace(), library)
    trySeat({ plan: previewSeat(latest, company, pattern), deliveryId })
  }

  async function borrow(signal: AbortSignal) {
    const current = posted ? await refresh(signal) : order
    requireCurrent(current, signal)
    const preview = previewSeat(current, company)
    const site = occupant(target, company, currentSpace())
    if (preview.kind !== 'borrow') {
      throw new Error('没有可直接借用的成套工位，原布置未动。')
    }
    installSeat(current, preview, site.place.seats, site.members)
  }

  async function adopt(signal: AbortSignal) {
    const current = await refresh(signal)
    const id = await checkKit(current, deliveries)
    requireCurrent(current, signal)
    if (
      !kit ||
      kit.id !== id ||
      !current.installation ||
      current.installation.deliveryId !== id ||
      !locateInstalled(current.installation, currentSpace())
    ) {
      throw new Error('原位或留版已变，请重新核对后再采用。')
    }
    const saved = await updateDesk({ action: 'adopt', id, value: true })
    if (!saved.some((file) => file.id === id && file.adopted)) {
      throw new Error('未能读回采用记录，请核对成品柜。')
    }
  }

  async function install(signal: AbortSignal) {
    if (!proposal) {
      return
    }
    const deliveryId = await checkKit(order, deliveries)
    const latest = await refresh(signal)
    if (latest.seatReuse) {
      await library?.ready()
    }
    requireCurrent(latest, signal)
    if (deliveryId !== proposal.deliveryId || !canBuild(latest)) {
      trySeat(undefined)
      throw new Error('决定或部件已变化，未动原布置。')
    }
    const { place, members } = occupant(latest.target, company, currentSpace())
    const pattern = currentSeatPattern(latest, company, currentSpace(), library)
    installSeat(latest, proposal.plan, place.seats, members, deliveryId, pattern)
    trySeat(undefined)
  }

  function withdraw() {
    const place = workPlaces(company, currentSpace()).find((p) => p.id === installed?.room.id)
    if (!place) {
      throw new Error('未确认原房间的最新名册，暂时保留现场。')
    }
    withdrawSeat(order, place.seats, placeMembers(place, company))
  }

  if (vacant && !posted && !installation) {
    return (
      <div className={row}>
        {existingSeat?.personId === target.botId ? (
          <span className={hint}>本人已有固定座位，可直接去现场。</span>
        ) : (
          <>
            <Button size="sm" disabled={unavailable} onClick={() => void run(borrow)}>
              使用现有空位
            </Button>
            <span className={hint}>沿用原有桌椅，保留其他同事的位置。</span>
          </>
        )}
      </div>
    )
  }
  return (
    <>
      {!installation && (
        <>
          {vacant ? (
            <Button
              size="sm"
              disabled={unavailable || !canBuild(order)}
              onClick={() => void run(borrow)}
            >
              使用现有空位
            </Button>
          ) : (
            <p className={hint}>{missing(order)}</p>
          )}
          {!vacant && productionOf(order) && !proposal && (
            <Button size="sm" disabled={unavailable} onClick={() => void run(prepare)}>
              核对部件并预摆
            </Button>
          )}
          {proposal && (
            <>
              <SitePreview plan={proposal.plan} />
              <div className={row}>
                <Button size="sm" disabled={unavailable} onClick={() => void run(install)}>
                  按预摆安装
                </Button>
                <Button size="sm" variant="ghost" onClick={() => trySeat(undefined)}>
                  取消预摆
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {installation && order.status !== 'restored' && (
        <>
          <p className={hint}>
            {installed
              ? `已回读原位桌椅 · 布置第 ${installation.saved} 版`
              : '原位已变，先核对现场。'}
          </p>
          {kit && (
            <div className={row}>
              <span className={hint}>
                安装依据 · {kit.filename} · {kit.adopted ? '成品柜已采用' : '尚未登记采用'}
              </span>
              {installed && !kit.adopted && (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={unavailable || !canBuild(order)}
                  onClick={() => void run(adopt)}
                >
                  采用这份生产留版
                </Button>
              )}
            </div>
          )}
          {installed && order.status === 'installed' && (
            <p className={hint}>去现场让本人实际试用，再回这张单记下结果。</p>
          )}
          {installed && order.status === 'testing' && (
            <>
              <Field label="本人试用记录">
                <Textarea
                  rows={2}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => record(e.target.value)}
                  placeholder="本人从哪张桌子打开了什么项目或工具，实际结果如何"
                />
              </Field>
              <Button
                size="sm"
                disabled={unavailable || !note.trim()}
                onClick={() =>
                  void run(async (signal) => {
                    const latest = posted ? await refresh(signal) : order
                    if (
                      installation.kind === 'desk' &&
                      (await checkKit(latest, deliveries)) !== installation.deliveryId
                    ) {
                      throw new Error('生产留版和现场安装件不一致，请重新核实。')
                    }
                    requireCurrent(latest, signal)
                    retestSeat(latest, company, pins, note)
                  })
                }
              >
                核对入口并登记复试通过
              </Button>
            </>
          )}
          {installed && (
            <Button
              size="sm"
              variant="outline"
              disabled={unavailable}
              onClick={() => void run(withdraw)}
            >
              撤回本单布置
            </Button>
          )}
        </>
      )}
    </>
  )
}
