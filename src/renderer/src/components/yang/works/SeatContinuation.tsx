import { Button } from '@/components/ui/button'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { AssetLibrary } from '../assets'
import { hint } from '../company/elements'
import type { Company } from '../company/roster'
import type { Space } from '../space'
import type { SessionRow } from '../workshop/history'
import { continueSeat, stillAvailable, type SeatOffer } from './continue-order'
import type { WorkOrder } from './model'

type Props = {
  order: WorkOrder
  company: Company
  space: Space
  library: AssetLibrary | null
  deliveries: readonly Delivery[]
  evidence: SessionRow[]
  offer?: SeatOffer
  show: (rows: SessionRow[]) => void
  run: (operation: (signal: AbortSignal) => Promise<void>) => Promise<void>
}

export function interruptedStatus(order: WorkOrder, evidence: SessionRow[]) {
  if (order.intent !== 'expand' || order.installation) {
    return
  }
  const last = order.receipts.at(-1)
  if (last?.role !== 'engineering') {
    return
  }
  const row = evidence.find((r) => r.turn.operationId === last.operationId)
  if (order.continuation && !evidence.some((r) => r.post.id === order.continuation?.messageId)) {
    return '续办回执待核'
  }
  if (last.action === 'blocked' && row?.turn.outcome === 'cancellation') {
    return '工务跟进已停止'
  }
  if (order.continuation && last.action !== 'build') {
    if (last.action === 'blocked') {
      return '续办回执待核'
    }
    if (last.action === 'review') {
      return row?.turn.outcome === 'success' ? '续办意见待核实' : '等待工务本人回复'
    }
  }
  return undefined
}

export function SeatContinuation(props: Props) {
  const { order, evidence, offer, run, show, space } = props
  const next = order.continuation
  if (next) {
    const answer = evidence.find((r) => r.post.id === next.messageId)
    return (
      <details className={hint}>
        <summary>
          {answer
            ? `续办记录 · 原群第 ${answer.post.sequence} 条`
            : '续办帖待核对 · 请查看原群，勿重复派发'}
        </summary>
        <p>原停止记录和生产留版已保留。以本人在续办帖的回复为准。</p>
        <details>
          <summary>核对续办编号</summary>
          <p className="whitespace-pre-wrap">{next.request}</p>
          <p>
            续办帖 {next.messageId} · 经理决定 {next.approvalId} · 原件校验 {next.sha256}
          </p>
        </details>
      </details>
    )
  }
  if (!offer || !stillAvailable(props, offer, space)) {
    return null
  }
  const { proof, data } = offer
  return (
    <details className="space-y-2 text-xs">
      <summary>请原工务继续</summary>
      <p>
        {proof.group.name} · 只点名 {offer.who}，群内成员可见。
      </p>
      <p>
        原件是{offer.author}在第 {proof.production.sequence} 条交的工位安装单。已核对留版内容。
      </p>
      <p>{offer.body}</p>
      <p className={hint}>
        会在原话题另发一条续办请求，保留第 {proof.stop.post.sequence}{' '}
        条停止记录。本人确认后才能预摆。
      </p>
      <details>
        <summary>核对续办编号</summary>
        <p className="whitespace-pre-wrap">{data.request}</p>
        <p>
          经理决定 {data.approvalId} · 原件校验 {data.sha256}
        </p>
      </details>
      <Button
        size="sm"
        onClick={() =>
          void run(async (signal) => {
            const state = await continueSeat(props, offer, signal)
            show(state.rows)
          })
        }
      >
        确认请原工务继续
      </Button>
    </details>
  )
}
