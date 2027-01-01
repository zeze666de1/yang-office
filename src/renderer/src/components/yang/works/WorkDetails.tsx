import { useState } from 'react'
import { z } from 'zod'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { Button } from '@/components/ui/button'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Reveal } from '../building/stations/editions'
import { Choice, heading, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import { lookSlots, partFor, slots } from '../expressions/catalogue'
import { floorStyles, pieceKinds, wallStyles } from '../rooms/parts'
import type { Space } from '../space'
import { openChange } from '../studio'
import { TextProof } from '../TextProof'
import type { SessionRow } from '../workshop/history'
import { Attachment, SavedVersion } from './Attachment'
import { originalVersion, workScope } from './brief'
import { orderTitle, staffLabel } from './identity'
import type { WorkOrder } from './model'
import { visitSite } from './site'
import { canWithdrawSeatDraft, seatDraftReasons, withdrawnSeatDraft } from './store'
import {
  canReadReceipt,
  originalFiles,
  receiptRow,
  receiptTarget,
  repairReplyLabel
} from './receipt-origin'
import { receiptSummary } from './receipt-summary'
import { visitReceipt } from './receipt-visit'
import { ReceiptText } from './ReceiptText'

const actions = {
  approve: '批准施工',
  decline: '暂不批准',
  escalate: '请老板决定',
  review: '待核实',
  deliver: '已交件',
  build: '工务接手',
  test: '复试回报',
  note: '收悉',
  blocked: '处理受阻'
}

type Props = {
  company: Company
  order: WorkOrder
}

const lookRevision = z.uuid()

function originalLabel(target: WorkOrder['target']) {
  const { part, version, kindId } = target
  if (target.kind === 'appearance') {
    const slot = lookSlots.find((key) => key === part)
    if (!slot) {
      return part ? '造型部位待核对' : '整体造型'
    }
    // A saved look revision describes the entire outfit. Only the selected part identifies its style.
    const known =
      version && (/^original-[a-f0-9]{8}$/.test(version) || lookRevision.safeParse(version).success)
    const style = known && partFor(slot, kindId)
    const label = !style
      ? '原款待核对'
      : style.id === 'original' && slot !== 'face'
        ? '原装'
        : style.label
    return `${slots[slot]} · ${label}`
  }
  if (target.kind === 'room' && (part === 'wall' || part === 'floor')) {
    const styles = part === 'wall' ? wallStyles : floorStyles
    const name = styles.find((s) => s.id === version)?.label
    return `${part === 'wall' ? '墙面' : '地板'} · ${name ?? '原样待核对'}`
  }
  if (target.kind === 'room' || target.kind === 'furniture' || target.kind === 'seat') {
    const name = part && (pieceKinds.find((k) => k.id === part)?.label ?? '指定部位')
    const layout =
      version && (target.roomId && /^\d+$/.test(version) ? originalVersion(target) : '原版待核对')
    return [name, layout].filter(Boolean).join(' · ')
  }
  return [part, originalVersion(target)].filter(Boolean).join(' · ')
}

export function WorkSummary({
  order,
  company,
  status,
  review,
  roomTitle,
  originalFile,
  location,
  visit,
  groupId,
  openRoom
}: Props & {
  status: string
  review?: SessionRow
  roomTitle?: string
  originalFile: (id: string) => Delivery | undefined
  location?: string
  visit: () => void
  groupId?: string
  openRoom: (room: string) => void
}) {
  const { target } = order
  const withdrawn = withdrawnSeatDraft(order)
  return (
    <>
      <div className={row}>
        <h3 className={heading}>{orderTitle(order, company)}</h3>
        <span className={hint}>
          工单第 {order.revision} 版 · {withdrawn ? '草稿已撤下' : status}
        </span>
      </div>
      {review?.answer && review.post.id !== order.posted?.postId && (
        <p className={hint}>
          经理回复节选 · #{review.post.sequence} ·{' '}
          {receiptSummary(review.answer).split(/\r?\n\s*\r?\n/, 1)[0]}
        </p>
      )}
      <p className="whitespace-pre-wrap text-sm">{order.description}</p>
      <p className={hint}>
        {[roomTitle, originalLabel(target), workScope(order)].filter(Boolean).join(' · ')}
      </p>
      {order.source && (
        <p className={hint}>由{staffLabel(company, order.source.botId) ?? '同事'}提议</p>
      )}
      {(order.attachments.length > 0 || target.kind === 'delivery') && (
        <div className="grid gap-2 @md:grid-cols-2">
          {target.kind === 'delivery' && (
            <SavedVersion label="指定原件 · 改这一版" file={originalFile(target.id)} />
          )}
          {order.attachments.map((a) =>
            a.version === 'chat-image' ? (
              <Attachment key={a.id} item={a} />
            ) : (
              <SavedVersion key={a.id} label="仅供参考 · 保持原样" file={originalFile(a.id)} />
            )
          )}
        </div>
      )}
      <details className={hint}>
        <summary>核对来源编号</summary>
        <p>工单 · {order.id}</p>
        {order.seatReuse && (
          <p>
            共用摆法原单 · {order.seatReuse.sourceOrderId} · 第{' '}
            {order.seatReuse.sourceOrderRevision} 版
          </p>
        )}
        <p>对象 · {target.instanceId ?? target.id}</p>
        {target.part && <p>部位编号 · {target.part}</p>}
        {target.kindId && <p>款式编号 · {target.kindId}</p>}
        {target.version && <p>原件版本 · {target.version}</p>}
        {order.source && <p>提议回合 · {order.source.operationId}</p>}
        {target.toolOperationId && !order.source && <p>原工具回合 · {target.toolOperationId}</p>}
        {order.attachments
          .filter((a) => a.version !== 'chat-image')
          .map((a) => (
            <p key={a.id}>参考留版 · {a.id}</p>
          ))}
      </details>
      <div className={row}>
        {location && (
          <Button size="xs" variant="outline" onClick={visit}>
            去现场
          </Button>
        )}
        {groupId && (
          <Button size="xs" variant="outline" onClick={() => openRoom(groupId)}>
            看原群分工
          </Button>
        )}
        {!withdrawn && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              openChange(target, {
                orderId: order.id,
                scope: order.scope,
                attachments: order.attachments
              })
            }
          >
            标注或补图
          </Button>
        )}
      </div>
    </>
  )
}

export function SeatDraft({
  order,
  space,
  withdraw
}: {
  order: WorkOrder
  space: Space
  withdraw: (reason: string) => void
}) {
  const [reason, select] = useState('-')
  const ref = order.seatReuse
  const withdrawn = withdrawnSeatDraft(order)
  if (!ref || (!withdrawn && !canWithdrawSeatDraft(order))) {
    return null
  }
  const source = space.rooms.find((r) =>
    r.pieces.some((p) => p.instanceId === ref.deskId && p.origin?.orderId === ref.sourceOrderId)
  )
  return (
    <div className="space-y-2 text-xs">
      {withdrawn ? (
        <p role="status">
          撤下原因 · {order.problem}。未交办。可从原桌按现版借用，或到「还缺工位」另提。
        </p>
      ) : (
        <details>
          <summary>撤下借样草稿</summary>
          <p className={hint}>保留原话和历史。不会搬动桌椅，也不会发出新单。</p>
          <Choice
            label="撤下原因"
            value={reason}
            onChange={select}
            options={[
              ['-', '请选择原因'],
              ...seatDraftReasons.map((reason): [string, string] => [reason, reason])
            ]}
          />
          <Button
            size="xs"
            variant="outline"
            disabled={reason === '-'}
            onClick={() => withdraw(reason)}
          >
            确认撤下草稿
          </Button>
        </details>
      )}
      {source && (
        <Button size="xs" variant="outline" onClick={() => visitSite(source.id, ref.deskId)}>
          回原桌看摆法
        </Button>
      )}
    </div>
  )
}

function Edition({ file }: { file: Delivery }) {
  return (
    <div className={row}>
      <span className={hint} title={file.original}>
        {file.filename} · {file.author} · 留版 {file.id.slice(-8)}
      </span>
      <Reveal row={file} />
      <TextProof row={file} />
    </div>
  )
}

export function WorkReceipts({
  order,
  company,
  evidence,
  files,
  openRoom
}: Props & {
  evidence: SessionRow[]
  files: Delivery[]
  openRoom: (room: string) => void
}) {
  const expand = order.intent === 'expand'
  const profile = useAppStoreKey('activeOrcaProfileId')
  const group = company.groups.find((g) => g.hostId === 'local' && g.id === order.posted?.groupId)
  const rows = order.receipts.map((r) => {
    const reply = receiptRow(order, r, evidence)
    const editions = reply ? originalFiles(r, reply, files) : []
    return { r, reply, editions }
  })
  const attached = new Set(rows.flatMap(({ editions }) => editions))
  const remaining = files.filter(
    (file) => !attached.has(file) && files.filter((other) => other.id === file.id).length === 1
  )
  return (
    <>
      {rows.map((item) => {
        const { r, reply, editions } = item
        const repair = order.target.kind === 'software' ? repairReplyLabel(item, rows) : undefined
        const origin = reply && receiptTarget(reply)
        const name = reply?.turn.botName || staffLabel(company, r.botId) || '原同事'
        const title = r.sequence == null ? name : `#${r.sequence} · ${name}`
        const ready = company.state === 'ready' && company.groupsLoaded && !company.problem
        const readable =
          profile && origin && group && ready && canReadReceipt(group, company.directory, origin)
        const feedback =
          reply?.turn.outcome === 'success' && reply.answer
            ? '本人反馈'
            : reply
              ? '本人回合未完成'
              : '本人回帖待核对'
        const action =
          expand &&
          r.role === 'engineering' &&
          r.action === 'blocked' &&
          reply?.turn.outcome === 'cancellation'
            ? '本次跟进已停止'
            : expand && r.role === 'engineering' && r.action === 'note'
              ? '工务跟进中 · 暂无新意见'
              : r.repairScope === 'source'
                ? r.candidateTrial
                  ? '仅批准副本修复与候选复试'
                  : '仅批准隔离副本核修'
                : (repair ?? actions[r.action])
        return (
          <div key={r.operationId} className="space-y-1 border-l pl-2 text-xs">
            <p>
              {title} ·{' '}
              {expand && r.role === 'design' && r.action === 'deliver'
                ? '设计已选型'
                : expand && r.role === 'user' && r.action === 'review'
                  ? feedback
                  : action}
            </p>
            {reply?.answer && (
              <ReceiptText
                text={reply.answer}
                title={title}
                source={readable ? { companyId: profile, order, row: reply } : undefined}
              />
            )}
            {readable ? (
              <Button
                size="xs"
                type="button"
                variant="outline"
                aria-label={`回原帖 · ${title}`}
                onClick={() =>
                  visitReceipt(
                    order,
                    { companyId: profile, key: origin, title, text: reply?.answer ?? null },
                    openRoom
                  )
                }
              >
                回原帖
              </Button>
            ) : (
              <span className={hint}>暂不能定位原帖</span>
            )}
            {editions.map((file) => (
              <Edition key={file.id} file={file} />
            ))}
          </div>
        )
      })}
      {remaining.length > 0 && <p className={hint}>本单其他留版</p>}
      {remaining.map((file) => (
        <Edition key={file.id} file={file} />
      ))}
    </>
  )
}
