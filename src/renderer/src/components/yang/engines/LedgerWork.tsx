import { useIntlLocale } from '@/i18n/use-translate'
import { useState } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { nativeChatReplyQuoteOf } from '@/components/native-chat/composer/reply/native-chat-reply-quote'
import { Button } from '@/components/ui/button'
import { findBotGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import type { OfficeSession, UsageLine } from '../../../../../shared/yang-engines/ledger'
import { useOfficeInbox } from '../chat/inbox-store'
import { DeliveryUse } from '../DeliveryUse'
import { DeliveryVersion } from '../DeliveryVersion'
import { GameArt } from '../illustration'
import { Reveal } from '../building/stations/editions'
import { isPracticeRequest } from '../growth/lesson'
import { roomRows, trialRows } from '../workshop/history'
import { useWorkOrders } from '../works'
import { reworkOperations } from './ledger-rework'
import { openSource } from './use-office-sessions'

type Scope = {
  person?: string
  project?: string
  groups: readonly BotGroup[]
  since: number
}

export function useLedgerScope(
  groups: Scope['groups'],
  person: string | undefined,
  project: string | undefined,
  range: 'all' | '7d' | '30d' | '90d'
) {
  const cutoff = new Date(useNow(60_000))
  cutoff.setHours(0, 0, 0, 0)
  if (range !== 'all') {
    cutoff.setDate(cutoff.getDate() - Number.parseInt(range, 10) + 1)
  }
  return { person, project, groups, since: range === 'all' ? 0 : cutoff.getTime() }
}

export function UsedVersions({ person, project, groups, since }: Scope) {
  const locale = useIntlLocale()
  const { deliveries, deskLoaded } = useOfficeInbox()
  const [all, showAll] = useState(false)
  const used = deliveries
    .filter(
      (row) =>
        row.adopted != null &&
        row.adopted >= since &&
        (!person || row.person === person) &&
        (!project ||
          row.room === project ||
          findBotGroupRoom(groups, row.room)?.group.id === project)
    )
    .sort((a, b) => (b.adopted ?? 0) - (a.adopted ?? 0))
  return (
    <section className="min-w-0 space-y-2 rounded-md border p-3" aria-label="实际采用的版本">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <GameArt name="trophy" size={23} />
        实际采用{deskLoaded ? ` · ${used.length} 份` : ''}
      </h4>
      <p className="text-muted-foreground">按采用日期、员工和项目统计，不按模型分摊费用。</p>
      {!deskLoaded ? <p>正在核对交付柜…</p> : !used.length && <p>当前范围没有采用记录。</p>}
      {used.slice(0, all ? undefined : 3).map((row) => {
        const room = findBotGroupRoom(groups, row.room)
        return (
          <article key={row.id} className="space-y-1 border-t pt-2 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-2">
              <b className="min-w-0 grow basis-32 break-all">{row.filename}</b>
              <DeliveryVersion row={row} rows={deliveries} />
              <Reveal row={row} />
            </div>
            <p>
              {row.author} · {room?.group.name || '原项目'}
            </p>
            <p className="text-muted-foreground">
              {new Date(row.recorded).toLocaleString(locale)} 收件
              {row.adopted != null && ` · ${new Date(row.adopted).toLocaleString(locale)} 采用`}
            </p>
            <DeliveryUse row={row} />
          </article>
        )
      })}
      {used.length > 3 && (
        <Button type="button" variant="ghost" size="xs" onClick={() => showAll(!all)}>
          {all ? '收起' : '查看所有采用版本'}
        </Button>
      )}
    </section>
  )
}

export function ActivityCosts({
  groups,
  person,
  project,
  since,
  selected,
  model
}: Scope & {
  selected: readonly { session: OfficeSession; line: UsageLine }[]
  model: string
}) {
  const locale = useIntlLocale()
  const [expanded, expand] = useState(false)
  const { deliveries } = useOfficeInbox()
  const orders = useWorkOrders()
  const [error, setError] = useState<string | null>(null)
  const room = project ? findBotGroupRoom(groups, project) : null
  const transcript = useBotGroupTranscript(
    room?.group,
    room?.threadId,
    expanded && !!room,
    setError
  )
  const rows = roomRows(transcript.data, project)
    .filter((r) => (!person || r.turn.botId === person) && r.post.createdAt >= since)
    .map((row) => {
      const quote = nativeChatReplyQuoteOf(row.post.text)
      return quote ? { ...row, post: { ...row.post, text: quote.rest } } : row
    })
  const trials = new Set(trialRows(rows))
  const reworks = reworkOperations(rows, orders, deliveries)
  const sessions = new Map<
    string,
    { id: string; botId: string; name: string; work: number; trial: number }
  >()
  for (const row of rows) {
    const { turn } = row
    const rework = reworks.has(turn.operationId)
    if (room && isPracticeRequest(room.group, row, deliveries)) {
      trials.add(row)
    }
    if (!rework && !trials.has(row)) {
      continue
    }
    const key = JSON.stringify([turn.sessionId, turn.botId])
    const item = sessions.get(key) ?? {
      id: turn.sessionId,
      botId: turn.botId,
      name: turn.botName,
      work: 0,
      trial: 0
    }
    if (rework) {
      item.work++
    }
    if (trials.has(row)) {
      item.trial++
    }
    sessions.set(key, item)
  }
  const lines = new Map(selected.map((item) => [item.session.summary.sessionId, item]))
  return (
    <details className="rounded-md border p-2" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">返工、探索与生活用量</summary>
      <p>生活 · 茶水间演出不调用模型。员工自主玩乐单列娱乐用量，不摊入项目。</p>
      {!room ? (
        <p>选择项目或话题，可核对返工和探索记录。</p>
      ) : error ? (
        <p role="alert">
          暂时读不到原话题。
          <Button type="button" size="xs" variant="ghost" onClick={transcript.refresh}>
            重试
          </Button>
        </p>
      ) : !transcript.data ? (
        <p>正在核对原话题…</p>
      ) : (
        <>
          <p className="text-muted-foreground">
            按本人发出的指定原稿修订、附图修改、配套修订、返修登记、试用单和带教试用识别，可能漏记或误认。按发起日期列出，词元沿用当前筛选的整段会话总量，不重复相加。
          </p>
          {!sessions.size && <p>已读记录中未找到对应的返工或探索。</p>}
          {[...sessions].map(([key, item]) => {
            const { id } = item
            const candidate = lines.get(id)
            const matched =
              candidate &&
              candidate.session.bot.id === item.botId &&
              (candidate.session.threadId ?? candidate.session.group?.id) === project
                ? candidate
                : undefined
            return (
              <div key={key} className="border-t pt-1">
                <p>
                  {item.name} · 返工 {item.work} 次 · 探索 {item.trial} 次 · 会话 {id.slice(-8)}
                </p>
                {matched ? (
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span>会话总量 {matched.line.tokens.toLocaleString(locale)} 个词元</span>
                    <Button
                      size="xs"
                      type="button"
                      variant="outline"
                      onClick={() => openSource(matched.session)}
                    >
                      查看会话
                    </Button>
                  </div>
                ) : (
                  <p>{model ? '当前模型筛选下无对应会话用量。' : '会话用量未知'}</p>
                )}
              </div>
            )
          })}
          {transcript.data.hasEarlier && (
            <Button type="button" variant="ghost" size="xs" onClick={transcript.loadEarlier}>
              核对更早记录
            </Button>
          )}
        </>
      )}
    </details>
  )
}
