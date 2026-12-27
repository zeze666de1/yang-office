import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useIntlLocale } from '@/i18n/use-translate'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { groupHistory } from '../../../../../shared/yang-company/collaboration'
import { openInOffice } from '../building/route'
import { useOfficeInbox } from '../chat/inbox-store'
import { useCompany } from '../company/roster'
import { badgeName } from '../company/badges'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { useSpace } from '../space'
import { visitSite } from '../works/site'
import { useWorkOrders, worksEntry, workStatusLabel } from '../works'
import { useCrew } from './crew'
import { crewWorkFor } from './crew-work'
import { useLessonRooms } from './use-lesson-rooms'
import { Replies } from './LessonReceipts'

type Props = {
  personId: string
  onDelivery?: (room: string, id: string) => void
  onProject?: (room: string) => void
}

const roles = {
  build: '施工',
  deliver: '交件',
  test: '复验',
  approve: '批准',
  decline: '退回',
  review: '研判',
  escalate: '提请',
  blocked: '受阻',
  note: '补充'
}

function OriginalPost({ row, project }: { row: Delivery; project: (room: string) => void }) {
  const { groups } = useCompany()
  const origin = findBotGroupRoom(groups, row.room)
  const group = origin?.group.hostId === 'local' ? origin.group : undefined
  const [error, report] = useState<string | null>(null)
  const { data, loadEarlier } = useBotGroupTranscript(group, origin?.threadId, !!group, report)
  if (!group || error || !data) {
    return <p>{group && !error ? '正在核对原帖…' : '原群暂时无法核对。'}</p>
  }
  const turn = groupHistory(data, group, origin?.threadId).find(
    (item) =>
      item.botId === row.person && !item.turn.revoked && item.id === row.operation.split('#', 1)[0]
  )
  const post = data.messages.find(
    (message) =>
      message.groupId === group.id &&
      message.threadId === origin?.threadId &&
      message.turns.some(
        (t) =>
          !t.revoked &&
          t.operationId === turn?.id &&
          t.botId === row.person &&
          t.sessionId === turn?.turn.sessionId
      )
  )
  if (!turn || !post) {
    return (
      <p>
        本页未核到原版交件帖。
        {data.hasEarlier && (
          <Button variant="link" size="xs" onClick={() => void loadEarlier()}>
            再往前翻
          </Button>
        )}
      </p>
    )
  }
  return (
    <p className="break-all">
      <Button variant="link" size="xs" onClick={() => project(row.room)}>
        原版交件 · 第 {post.sequence} 条
      </Button>
      本人回合 · {turn.id}
    </p>
  )
}

function Trial({
  from,
  to,
  project
}: {
  from: Delivery
  to: Delivery
  project: (room: string) => void
}) {
  const company = useCompany()
  const original = findBotGroupRoom(company.groups, from.room)?.group
  const seat = useLessonRooms(company, original, to.person).find((s) => s.roomId === to.room)
  return seat ? (
    <Replies seat={seat} row={from} onProject={project} target={to} />
  ) : (
    <p>同源项目或无法核对试用席位，仅保留两版登记。</p>
  )
}

export function CrewEvidencePanel({ personId, onDelivery, onProject }: Props) {
  const locale = useIntlLocale()
  const evidence = useCrew(personId)
  const [checking, check] = useState<string>()
  const orders = useWorkOrders()
  const space = useSpace()
  const { deliveries } = useOfficeInbox()
  const { people } = useCompany()
  const author = (row: Delivery) => {
    const employee = people.find((person) => person.id === row.person)
    return employee ? badgeName(employee) : row.author
  }
  const byId = useMemo(() => new Map(deliveries.map((r) => [r.id, r])), [deliveries])
  const jobs = useMemo(() => crewWorkFor(orders, space, personId), [orders, space, personId])
  const proposals = orders.filter((o) => o.source?.botId === personId)
  const project = (room: string) =>
    onProject ? onProject(room) : openInOffice({ desk: 'chat', projectId: room, direct: false })
  const edition = (row: Delivery) => (
    <Button
      variant="link"
      className="max-w-full justify-start"
      size="xs"
      onClick={() =>
        onDelivery
          ? onDelivery(row.room, row.id)
          : openInOffice({ desk: 'gallery', projectId: row.room, itemId: row.id })
      }
    >
      <span className="truncate">
        {author(row)} · {row.filename}
      </span>
      {row.id.slice(0, 8)}
    </Button>
  )
  const links = evidence
    ? [...evidence.taught, ...evidence.learned, ...evidence.repeated].sort(
        (a, b) => b.target.adopted - a.target.adopted
      )
    : []
  const history = evidence?.history ?? []
  if (!links.length && !jobs.length && !proposals.length && !history.length) {
    return null
  }
  return (
    <section className="space-y-2 text-xs" aria-label="工作经验与工程记录">
      {links.length > 0 && <strong>两版复用登记 · 已核对两份不同的采用件</strong>}
      {links.map((use) => {
        const from = byId.get(use.source.id)
        const to = byId.get(use.target.id)
        const row = to?.reuse?.find((item) => item.id === use.id)
        if (!from || !to || !row) {
          return null
        }
        return (
          <article key={use.id} className="space-y-1 rounded-lg border p-2">
            <strong>
              {from.person === to.person
                ? '本人再用'
                : from.person === personId
                  ? `后续交付人 · ${author(to)}`
                  : `原版交付人 · ${author(from)}`}
            </strong>
            {from.person !== to.person && (
              <Button
                size="xs"
                variant="link"
                onClick={() =>
                  openInOffice({
                    desk: 'growth',
                    personId: from.person === personId ? to.person : from.person
                  })
                }
              >
                看对方工牌
              </Button>
            )}
            <p className="break-all">登记说明 · {row.change}</p>
            <p className="text-muted-foreground">
              {new Date(use.target.adopted).toLocaleDateString(locale)} · 后一版已采用
            </p>
            <div className="flex flex-wrap items-center gap-1">
              {edition(from)}
              <Button size="xs" variant="ghost" onClick={() => project(from.room)}>
                原话题
              </Button>
            </div>
            {from.useNote && <p className="break-all">原版用途 · {from.useNote}</p>}
            <div className="flex flex-wrap items-center gap-1">
              {edition(to)}
              <Button size="xs" variant="ghost" onClick={() => project(to.room)}>
                后一单
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => check(checking === use.id ? undefined : use.id)}
              >
                {checking === use.id ? '收起回执' : '核对跨项目试用回执'}
              </Button>
            </div>
            {to.useNote && <p className="break-all">后单用途 · {to.useNote}</p>}
            {checking === use.id && (
              <>
                <OriginalPost row={from} project={project} />
                <Trial from={from} to={to} project={project} />
              </>
            )}
          </article>
        )
      })}
      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer">借用与历史登记 · 不计复用 · {history.length}</summary>
          {history.map((entry) => {
            const from = byId.get(entry.sourceId)
            const to = byId.get(entry.targetId)
            const reason = {
              withdrawn: '已撤销或被修改',
              copy: '原样借用',
              unverified: '缺少有效凭据'
            }
            return (
              <article key={entry.id} className="break-all border-t py-1">
                {reason[entry.status]} · {new Date(entry.at).toLocaleString(locale)}
                {from?.adopted === null && <p>原版已撤回采用</p>}
                {to?.adopted === null && <p>后单已撤回采用</p>}
                <p>{to?.reuse?.find((u) => u.id === entry.id)?.change}</p>
                {from && edition(from)}
                {to && edition(to)}
              </article>
            )
          })}
        </details>
      )}
      {jobs.length > 0 && <strong>参与验收通过的工程</strong>}
      {jobs.map((job) => {
        const order = orders.find((o) => o.id === job.orderId)
        if (!order) {
          return null
        }
        return (
          <article
            key={JSON.stringify([job.orderId, job.revision])}
            className="rounded-lg border p-2"
          >
            <p className="break-all font-medium">
              {order.target.label} · 第 {job.revision} 版 ·{' '}
              {job.actions.map((a) => roles[a]).join('、')}
            </p>
            <p className="text-muted-foreground">
              {new Date(job.checkedAt).toLocaleDateString(locale)} ·{' '}
              {job.historical ? '历史验收' : '已验收'}
            </p>
            <p className="break-all">
              原帖 {job.postId} · 本人回合 {job.operations.join('、')}
            </p>
            <div className="flex flex-wrap gap-1">
              <Button
                size="xs"
                variant="link"
                onClick={() => openInOffice({ desk: 'company', entry: worksEntry(order.id) })}
              >
                看工程单
              </Button>
              <Button size="xs" variant="ghost" onClick={() => project(job.room)}>
                回原话题
              </Button>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => openInOffice({ desk: 'ledger', personId, projectId: job.room })}
              >
                查本人话题用量
              </Button>
              {job.instances.map((item) => (
                <Button
                  size="xs"
                  variant="outline"
                  key={JSON.stringify([item.roomId, item.instanceId])}
                  onClick={() => visitSite(item.roomId, item.instanceId, item.personId)}
                >
                  {item.personId ? '找使用人和工位' : '找实物'} · {item.instanceId.slice(-6)}
                </Button>
              ))}
              {job.deliveries.map((id) => {
                const file = byId.get(id)
                return (
                  file && (
                    <div key={id} className="min-w-0">
                      {edition(file)}
                    </div>
                  )
                )
              })}
            </div>
          </article>
        )
      })}
      {proposals.length > 0 && (
        <details>
          <summary className="cursor-pointer">提出的改进 · {proposals.length}</summary>
          {proposals.map((o) => (
            <Button
              key={o.id}
              size="xs"
              variant="link"
              className="max-w-full"
              onClick={() => openInOffice({ desk: 'company', entry: worksEntry(o.id) })}
            >
              <span className="truncate">
                {o.target.label} · {o.source?.operationId}
              </span>
              {workStatusLabel(o.status)}
            </Button>
          ))}
        </details>
      )}
    </section>
  )
}
