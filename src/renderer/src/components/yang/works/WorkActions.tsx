import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useOfficeAssets } from '../assets'
import { openInOffice } from '../building/route'
import { useOfficeInbox } from '../chat/inbox-store'
import { Choice, Problem, box, explain, hint, row } from '../company/elements'
import { useCompany, type Company } from '../company/roster'
import { seatInventory, useSpace } from '../space'
import type { SessionRow } from '../workshop/history'
import { latestDecision, requiresEngineer, workBrief } from './dispatch'
import { workStatusLabel, type WorkOrder } from './model'
import { readAssignment, recipients, requireCurrent, sendRequest, type Destination } from './orders'
import { repairReview } from './receipt-origin'
import { placeMembers, workLocation } from './seating'
import { visitSite } from './site'
import {
  appendWorksFeedback,
  reviseWork,
  useWorkOrders,
  withdrawnSeatDraft,
  withdrawSeatDraft
} from './store'
import { WorkParts } from './WorkParts'
import { TrialRecord, WorkHistory } from './WorkHistory'
import { Repair } from './Repair'
import { ToolConnection } from './ToolConnection'
import { SeatDraft, WorkReceipts, WorkSummary } from './WorkDetails'
import { SeatActions } from './SeatActions'
import { prepareContinuation, type SeatOffer } from './continue-order'
import { interruptedStatus, SeatContinuation } from './SeatContinuation'

type Props = {
  company: Company
  order: WorkOrder
  onProject?: (room: string) => void
}

const routeId = (d: Destination) => JSON.stringify([d.group.id, d.threadId, d.botId])

type WorkOperation = (signal: AbortSignal) => Promise<void> | void

async function runWork(
  operation: WorkOperation,
  controller: RefObject<AbortController | null>,
  setBusy: (value: boolean) => void,
  report: (message: string | null) => void
) {
  if (controller.current) {
    return
  }
  const current = new AbortController()
  controller.current = current
  setBusy(true)
  report(null)
  try {
    await operation(current.signal)
  } catch (err) {
    if (!current.signal.aborted) {
      report(explain(err))
    }
  } finally {
    if (controller.current === current) {
      controller.current = null
      setBusy(false)
    }
  }
}

export function WorkCard({ company, order, onProject }: Props) {
  const { deliveries } = useOfficeInbox()
  const library = useOfficeAssets()
  const space = useSpace()
  const [choice, choose] = useState<string>()
  const [problem, report] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, write] = useState('')
  const [evidence, show] = useState<SessionRow[]>([])
  const [offer, propose] = useState<SeatOffer>()
  const context = { company, deliveries, library }
  const controller = useRef<AbortController | null>(null)
  const { target, posted, installation } = order
  const withdrawn = withdrawnSeatDraft(order)
  const destination = recipients(order, company)
  const selected = destination.length === 1 ? routeId(destination[0]) : (choice ?? '-')
  const recipient = destination.find((d) => routeId(d) === selected)
  const groupId =
    posted?.threadId ??
    posted?.groupId ??
    recipient?.threadId ??
    recipient?.group.id ??
    target.threadId ??
    target.groupId
  const originalRoom = company.groups.some(
    (g) => g.hostId === 'local' && (g.id === groupId || g.threads?.some((t) => t.id === groupId))
  )
  const originalFile = (id: string) =>
    originalRoom ? deliveries.find((f) => f.id === id && f.room === groupId) : undefined
  const unavailable = company.state !== 'ready' || !!company.problem || !company.groupsLoaded
  const decision = latestDecision(order)
  const review = repairReview(order, decision, evidence)
  const status =
    target.kind === 'tool' &&
    order.status === 'review' &&
    evidence.some(
      ({ turn }) => turn.operationId === decision?.operationId && turn.outcome === 'success'
    )
      ? '接线范围待确认'
      : review
        ? '经理已回复 · 尚未核到修复许可'
        : workStatusLabel(order.status, order)
  const { installed, piece, location, room, roomTitle } = workLocation(order, company, space)
  const expand = order.intent === 'expand'
  const place = expand && !installation && room ? room : undefined
  const inventory = place && seatInventory(place, place.seats, space, placeMembers(place, company))
  const existingSeat = target.botId ? inventory?.assigned.get(target.botId) : undefined
  const vacant = !order.seatReuse && (!!existingSeat || !!inventory?.free.length)
  const allFiles = new Set(order.receipts.flatMap((receipt) => receipt.deliveryIds))
  const files = deliveries.filter((file) => file.room === groupId && allFiles.has(file.id))
  const kit =
    installation?.kind === 'desk' && installation.deliveryId
      ? files.find((file) => file.id === installation.deliveryId)
      : undefined
  const openRoom = (room: string) =>
    onProject ? onProject(room) : openInOffice({ desk: 'chat', projectId: room, direct: false })

  const run = (operation: WorkOperation) => runWork(operation, controller, setBusy, report)

  async function refresh(signal: AbortSignal) {
    propose(undefined)
    const state = await readAssignment(order, company, deliveries, signal)
    show(state.rows)
    const current = { ...context, order: state.order, evidence: state.rows }
    propose(await prepareContinuation(current, signal))
    return state.order
  }

  function refreshReceipts() {
    void run(async (signal) => {
      await refresh(signal)
    })
  }
  const load = useEffectEvent(refreshReceipts)
  useEffect(() => {
    if (posted?.postId && !unavailable) {
      load()
    }
  }, [posted?.postId, unavailable])
  useEffect(
    () => () => {
      controller.current?.abort()
      controller.current = null
    },
    []
  )

  function visit() {
    if (!location) {
      return
    }
    if (installed && order.status === 'installed') {
      reviseWork(order, { status: 'testing' })
    }
    visitSite(
      location,
      installed?.seatId ?? existingSeat?.instanceId ?? piece?.piece.instanceId ?? target.instanceId,
      target.botId
    )
  }

  async function decide(value: 'agree' | 'decline', signal: AbortSignal) {
    const latest = await refresh(signal)
    const instruction = latestDecision(latest)
    if (
      latest.intent !== 'structure' ||
      instruction?.action !== 'escalate' ||
      instruction.operationId !== decision?.operationId
    ) {
      throw new Error('结构改造意见刚有变化，请先看新方案。')
    }
    reviseWork(latest, {
      owner: value,
      ownerDecisionId: instruction.operationId,
      status: value === 'agree' ? 'making' : 'declined'
    })
  }

  const continuation = { ...context, order, space, evidence, offer, show, run }
  const seatActions = expand ? (
    <SeatActions
      order={order}
      company={company}
      space={space}
      library={library}
      deliveries={deliveries}
      existingSeat={existingSeat}
      installed={installed}
      kit={kit}
      vacant={vacant}
      unavailable={unavailable}
      run={run}
      refresh={refresh}
    />
  ) : null
  return (
    <fieldset
      className={`${box} wrap-anywhere`}
      disabled={busy}
      aria-label="施工单"
      data-work-order={order.id}
    >
      <WorkSummary
        order={order}
        company={company}
        status={interruptedStatus(order, evidence) ?? status}
        review={review}
        roomTitle={roomTitle}
        originalFile={originalFile}
        location={location}
        visit={() => void run(visit)}
        groupId={groupId}
        openRoom={openRoom}
      />
      {order.seatReuse && (
        <SeatDraft
          order={order}
          space={space}
          withdraw={(reason) =>
            void run(() => {
              withdrawSeatDraft(order, reason)
            })
          }
        />
      )}
      {withdrawn ? null : expand && vacant && !posted && !installation ? (
        seatActions
      ) : !posted && !installation ? (
        <>
          {destination.length ? (
            <Choice
              label="交到原群或话题"
              value={selected}
              onChange={choose}
              options={[
                ['-', '选择经办群和同事'],
                ...destination.map((d): [string, string] => [routeId(d), d.name])
              ]}
            />
          ) : (
            <p className={hint}>
              原群或话题缺少在岗的{requiresEngineer(order) ? '总经理' : '经办人'}
              ，请先核实成员和会话。
            </p>
          )}
          <details className={hint}>
            <summary>核对交办内容</summary>
            <p className="whitespace-pre-wrap">{workBrief(order, company, roomTitle)}</p>
          </details>
          <div className={row}>
            <Button
              size="sm"
              disabled={!recipient || unavailable}
              onClick={() => {
                if (recipient) {
                  void run(async (signal) => {
                    const saved = await sendRequest(
                      order,
                      recipient,
                      company,
                      deliveries,
                      signal,
                      library,
                      space
                    )
                    const reply = await readAssignment(saved, company, deliveries, signal)
                    show(reply.rows)
                  })
                }
              }}
            >
              {order.sending
                ? '核对并重试原投递'
                : requiresEngineer(order)
                  ? '交总经理'
                  : '交经办人'}
            </Button>
            <span className={hint}>
              仅点名接手人，所选群成员可见。{order.source && '将以你的身份转交同事提议。'}
            </span>
          </div>
        </>
      ) : (
        <>
          {posted && (
            <div className={row}>
              <Button size="xs" variant="outline" disabled={unavailable} onClick={refreshReceipts}>
                核对原群回执
              </Button>
              <span className={hint}>
                原群第 {posted.sequence} 条 · {recipient?.name ?? '请核对接手人'}
              </span>
            </div>
          )}
          <WorkReceipts {...{ order, company, evidence, files, openRoom }} />
          {expand && !installation && <SeatContinuation {...continuation} />}
          {!expand && !target.station && (
            <WorkParts
              order={order}
              files={files}
              company={company}
              run={run}
              refresh={refresh}
              unavailable={unavailable}
            />
          )}
          {order.status === 'owner' && (
            <div className={row}>
              <Button
                size="sm"
                disabled={unavailable}
                onClick={() => void run((signal) => decide('agree', signal))}
              >
                同意本版结构方案
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={unavailable}
                onClick={() => void run((signal) => decide('decline', signal))}
              >
                暂不改动
              </Button>
            </div>
          )}
          {seatActions}
          {order.checked && <p className={hint}>现场复试记录 · {order.checked.note}</p>}
          {order.checked && <TrialRecord checked={order.checked} openRoom={openRoom} />}
        </>
      )}
      {target.kind === 'software' && (
        <Repair order={order} files={files} unavailable={unavailable} run={run} refresh={refresh} />
      )}
      {target.kind === 'tool' && target.station && (
        <ToolConnection
          order={order}
          evidence={evidence}
          unavailable={unavailable}
          run={run}
          refresh={refresh}
        />
      )}
      {!!order.history.length && (
        <WorkHistory
          order={order}
          company={company}
          unavailable={unavailable}
          openRoom={openRoom}
          run={run}
        />
      )}
      {!withdrawn && (
        <details className="space-y-2 text-xs">
          <summary>再补一句</summary>
          {target.kind === 'tool' && target.station && (
            <p className={hint}>
              旧稿将作为背景一同交办。写清本版接线范围和执行人，未更改的限制继续保留。
            </p>
          )}
          <Textarea
            rows={2}
            value={feedback}
            maxLength={1000}
            aria-label="补充意见"
            onChange={(e) => write(e.target.value)}
          />
          <Button
            size="xs"
            variant="outline"
            disabled={!feedback.trim()}
            onClick={() =>
              void run(() => {
                requireCurrent(order)
                appendWorksFeedback(order.id, { description: feedback })
              })
            }
          >
            存为下一版
          </Button>
          <p className={hint}>保留旧件和原话题。新要求需重新交办。</p>
        </details>
      )}
      {busy && (
        <p className={hint} role="status">
          正在核对…
        </p>
      )}
      <Problem message={problem} />
    </fieldset>
  )
}

export function WorkActions({ orderId }: { orderId: string }) {
  const company = useCompany()
  const order = useWorkOrders().find((o) => o.id === orderId)
  return order ? (
    <WorkCard key={`${order.id}/${order.revision}`} order={order} company={company} />
  ) : (
    <Problem message="这张单不在当前公司，请核对来源。" />
  )
}
