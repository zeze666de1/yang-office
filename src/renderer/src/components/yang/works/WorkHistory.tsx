import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { assetTargetFor, useOfficeAssets } from '../assets'
import { box, heading, hint, Problem, row } from '../company/elements'
import type { Company } from '../company/roster'
import { currentSpace, useSpace } from '../space'
import { orderTitle } from './identity'
import { workStatusLabel, type WorkOrder } from './model'
import { canReadReceipt } from './receipt-origin'
import { openReceiptRoom, visitReceipt } from './receipt-visit'
import { RepairObservations } from './Repair'
import { placeMembers, workPlaces } from './seating'
import { findPiece, locateInstalled, visitSite, withdrawSeat } from './site'
import { installationAt } from './store'
import { disconnectTool } from './tool-link'
import { undoPart } from './WorkParts'

type Props = {
  order: WorkOrder
  company: Company
  unavailable: boolean
  openRoom: (room: string) => void
  run: (operation: (signal: AbortSignal) => Promise<void> | void) => Promise<void>
}

export function TrialRecord({
  checked,
  openRoom
}: {
  checked: NonNullable<WorkOrder['checked']>
  openRoom: Props['openRoom']
}) {
  const { room, operationId, sequence, deliveryId, sha256 } = checked
  if (!room || !operationId) {
    return null
  }
  return (
    <div className={hint}>
      <Button size="xs" variant="outline" onClick={() => openRoom(room)}>
        回原项目看试用{sequence != null ? ` · 第 ${sequence} 条` : ''}
      </Button>
      <details className="my-1 [overflow-wrap:anywhere]">
        <summary>核对试用来源</summary>
        <p>原操作回合 · {operationId}</p>
        {deliveryId && <p>原件 · {deliveryId}</p>}
        {sha256 && <p>原件摘要 · {sha256}</p>}
      </details>
    </div>
  )
}

function Edition({ order, old }: { order: WorkOrder; old: WorkOrder['history'][number] }) {
  return (
    <>
      <p className="whitespace-pre-wrap">
        第 {old.revision} 版 · {workStatusLabel(old.status, order)} · {old.description}
      </p>
      <RepairObservations order={old} />
      {old.checked && <p>该版复试 · {old.checked.note}</p>}
    </>
  )
}

export function PastWorkOrder({
  order,
  company,
  revision,
  onCurrent
}: Pick<Props, 'order' | 'company'> & { revision: number; onCurrent: () => void }) {
  const t = useTranslate()
  const old = order.history.find((r) => r.revision === revision)
  return (
    <div className={box}>
      <h3 className={heading}>{orderTitle(order, company)}</h3>
      {old ? (
        <Edition order={order} old={old} />
      ) : (
        <Problem
          message={t(
            'yangOffice.work.orderNotFound',
            'This work order version is missing. Check the original post.'
          )}
        />
      )}
      <Button size="sm" variant="outline" onClick={onCurrent}>
        {t('yangOffice.work.currentOrder', 'View current version {{revision}}', {
          revision: order.revision
        })}
      </Button>
    </div>
  )
}

export function WorkHistory({ order, company, unavailable, openRoom, run }: Props) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const space = useSpace()
  const library = useOfficeAssets()
  const asset = assetTargetFor(order.target)

  async function withdraw(revision: number) {
    const saved = installationAt(order, revision)
    if (saved?.kind === 'asset') {
      await undoPart(order, library, revision)
      return
    }
    if (saved?.kind === 'tool') {
      disconnectTool(order, revision)
      return
    }
    const current = currentSpace()
    const site = saved && locateInstalled(saved, current)
    const place = site && workPlaces(company, current).find((p) => p.id === site.room.id)
    if (!place) {
      throw new Error('原工位已变，请先核对现场。')
    }
    withdrawSeat(order, place.seats, placeMembers(place, company), revision)
  }

  return (
    <details className={hint} open>
      <summary>以往 {order.history.length} 版</summary>
      {order.history.map((old) => {
        const { revision, posted } = old
        const key =
          posted && order.intent === 'repair' && order.target.kind === 'software'
            ? { ...posted, id: posted.postId }
            : undefined
        const group =
          key && company.groups.find((g) => g.hostId === 'local' && g.id === key.groupId)
        const saved = installationAt(order, revision)
        const seat = saved && locateInstalled(saved, space)
        const here = seat ?? (saved && findPiece(space, order.target))
        const applied =
          asset &&
          saved?.kind === 'asset' &&
          saved.assetId &&
          library?.frame(asset)?.changeId === saved.assetId
        const action = seat
          ? '布置'
          : applied
            ? '部件'
            : saved?.kind === 'tool' && here
              ? '接线'
              : undefined
        return (
          <div key={revision} className="space-y-1 py-1">
            <Edition order={order} old={old} />
            {old.checked && <TrialRecord checked={old.checked} openRoom={openRoom} />}
            {old.receipts.some((r) => r.repairScope === 'source') && (
              <p>
                {old.receipts.some((r) => r.candidateTrial)
                  ? '本版批复仅限副本修复与候选复试，未授权发布或安装。'
                  : '本版批复仅限隔离副本的源码核修。'}
              </p>
            )}
            {old.repairEvidence && (
              <p>
                修复依据 · {old.repairEvidence.change} · 恢复办法 · {old.repairEvidence.rollback}
              </p>
            )}
            <div className={row}>
              {posted && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    if (profile && key && group && canReadReceipt(group, company.directory, key)) {
                      visitReceipt(
                        order,
                        { companyId: profile, key, title: `原群第 ${key.sequence} 条`, text: null },
                        openRoom
                      )
                    } else if (key) {
                      openReceiptRoom(profile, posted.threadId ?? posted.groupId, openRoom)
                    } else {
                      openRoom(posted.threadId ?? posted.groupId)
                    }
                  }}
                >
                  原群第 {posted.sequence} 条
                </Button>
              )}
              {here && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    visitSite(
                      here.room.id,
                      seat?.seatId ?? order.target.instanceId,
                      order.target.botId
                    )
                  }
                >
                  去第 {revision} 版现场
                </Button>
              )}
              {action && (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={unavailable}
                  onClick={() => void run(() => withdraw(revision))}
                >
                  撤回第 {revision} 版{action}
                </Button>
              )}
            </div>
          </div>
        )
      })}
    </details>
  )
}
