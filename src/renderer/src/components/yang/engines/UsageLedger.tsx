import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { appStoreActions } from '@/store/actions'
import type { AutomationRunsPage } from '../../../../../shared/automations/history/automation-run'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { usageApiForHost } from '@/store/slices/usage/usage-host'
import {
  attributeUsage,
  receiptForRun,
  matchesReceipt,
  type RunReceipt,
  type OfficeSession,
  inScope,
  type UsageLine,
  type UsageSource
} from '../../../../../shared/yang-engines/ledger'
import { GameArt } from '../illustration'
import { ActivityCosts, UsedVersions, useLedgerScope } from './LedgerWork'
import { engineName, openSource, useOfficeSessions } from './use-office-sessions'

type Range = '7d' | '30d' | '90d' | 'all'
type Book = {
  source: UsageSource
  lines: UsageLine[]
  status: 'off' | 'error' | 'ready'
  note: string
  summary?: { cost: number | null; partial: boolean; count: number }
}
const sources = { claude: 'claudeUsage', codex: 'codexUsage', opencode: 'openCodeUsage' } as const
const limit = 1000

async function loadBook(source: UsageSource, range: Range): Promise<Book> {
  try {
    const api = usageApiForHost({ kind: 'local' }, sources[source])
    const scan = await api.getScanState()
    if (!scan.enabled) {
      return { source, lines: [], status: 'off', note: '尚未启用用量统计' }
    }
    // Folder homes may have no Git worktree. Only exact provider session ids enter the ledger.
    // getRecentSessions already requests a throttled refresh. Read the summary from that cache.
    const recentSessions = await api.getRecentSessions({ scope: 'all', range, limit })
    const { summary, scanState } = await api.getSnapshot({ scope: 'orca', range, limit: 0 })
    if (!scanState.enabled) {
      return { source, lines: [], status: 'off', note: '统计已关闭' }
    }
    const lines = recentSessions.map((row) => {
      const cache =
        'cacheReadTokens' in row
          ? row.cacheReadTokens + row.cacheWriteTokens
          : row.cachedInputTokens
      return {
        source,
        sessionId: row.sessionId,
        lastActiveAt: row.lastActiveAt,
        model: row.model,
        tokens: 'totalTokens' in row ? row.totalTokens : row.inputTokens + row.outputTokens + cache,
        input: row.inputTokens,
        output: row.outputTokens,
        cache
      }
    })
    const state = scanState.lastScanError
      ? '扫描异常，以下是缓存'
      : scanState.isScanning
        ? '正在扫描'
        : scanState.lastScanCompletedAt
          ? `更新于 ${new Date(scanState.lastScanCompletedAt).toLocaleString(getIntlLocale())}`
          : '尚未完成首次扫描'
    return {
      source,
      lines,
      status: 'ready',
      note: state + (recentSessions.length === limit ? ` · 仅最近 ${limit} 个会话` : ''),
      summary: {
        cost: summary.estimatedCostUsd,
        partial: 'hasUnpricedModels' in summary && summary.hasUnpricedModels,
        count: summary.sessions
      }
    }
  } catch {
    return { source, lines: [], status: 'error', note: '读取失败，请稍后刷新' }
  }
}

function usageSummary(books: Book[] | undefined, matched: number, count: number, total: number) {
  if (!books) {
    return '正在核对用量…'
  }
  if (matched) {
    return `${amount(count)} 个词元 · ${matched} 个会话`
  }
  if (books.every((b) => b.status === 'off')) {
    return '用量统计尚未开启'
  }
  if (!books.some((b) => b.status === 'ready')) {
    return '暂时读不到用量，请稍后刷新'
  }
  return total ? `${total} 个会话查不到这段时间的用量，合计未知` : '当前范围没有会话'
}

const amount = (n: number) => n.toLocaleString('zh-CN')
function money(n: number) {
  return n > 0 && n < 0.0001
    ? '不足 0.0001 美元'
    : `${n.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} 美元`
}

function RunCosts({
  sessions,
  model,
  since
}: {
  sessions: OfficeSession[]
  model: string
  since: number
}) {
  const locale = useIntlLocale()
  const [receipts, setReceipts] = useState<RunReceipt[]>([])
  const [cursor, setCursor] = useState<string | null>()
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const load = async () => {
    if (phase === 'loading' || cursor === null) {
      return
    }
    setPhase('loading')
    try {
      const page = await callRuntimeRpc<AutomationRunsPage>(
        { kind: 'local' },
        'automation.runs',
        { preview: true, limit: 50, ...(cursor ? { cursor } : {}) },
        { timeoutMs: 15000 }
      )
      const next = page.runs.flatMap((r) => {
        const item = receiptForRun(r)
        return item ? [item] : []
      })
      setReceipts((previous) =>
        Array.from(new Map([...previous, ...next].map((r) => [r.id, r])).values())
      )
      setCursor(page.nextCursor && page.nextCursor !== cursor ? page.nextCursor : null)
      setPhase('ready')
    } catch {
      setPhase('error')
    }
  }
  const byId = new Map(sessions.map((row) => [row.summary.sessionId, row]))
  const entries = receipts.flatMap((run) => {
    const session = byId.get(run.sessionId)
    return session &&
      matchesReceipt(session, run) &&
      (!model || model === run.model) &&
      run.at >= since
      ? [{ session, run }]
      : []
  })
  return (
    <div className="space-y-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">自动任务费用明细</span>
        {cursor !== null && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={phase === 'loading'}
            onClick={() => void load()}
          >
            {phase === 'loading'
              ? '正在核对…'
              : phase === 'error'
                ? '重试'
                : cursor
                  ? '继续查看更早记录'
                  : '查询已完成任务'}
          </Button>
        )}
      </div>
      {phase === 'error' && <p>未能读取任务记录。</p>}
      {phase === 'ready' && !entries.length && <p>已读任务中没有能核对到当前筛选的费用记录。</p>}
      {entries.map(({ session, run }) => (
        <div key={run.id} className="break-words border-t pt-1">
          <p>
            {session.bot.name} · {session.title} · {run.model || engineName(session.summary.agent)}
          </p>
          <p>
            {new Date(run.at).toLocaleString(locale)} · 任务尾号 {run.id.slice(-8)} ·{' '}
            {run.tokens == null ? '词元未知' : `${amount(run.tokens)} 个词元`} ·{' '}
            {run.estimate === null ? '费用未知' : `估算 ${money(run.estimate)}`}
          </p>
        </div>
      ))}
      <p className="text-muted-foreground">
        按任务结算记录时间筛选。只列能核对到同一会话的标价估算，可能与会话统计重叠，不再相加。
      </p>
    </div>
  )
}

export type UsageLedgerProps = { personId?: string; projectId?: string }

export function UsageLedger({ personId, projectId }: UsageLedgerProps = {}) {
  const locale = useIntlLocale()
  const { sessions, groups } = useOfficeSessions()
  const [chosenModel, setModel] = useState('')
  const [range, setRange] = useState<Range>('30d')
  const [revision, reload] = useState(0)
  const [data, setData] = useState<{ books: Book[]; range: Range; revision: number }>()
  useEffect(() => {
    let current = true
    void Promise.all(
      (['codex', 'claude', 'opencode'] as const).map((source) => loadBook(source, range))
    ).then((books) => {
      if (current) {
        setData({ books, range, revision })
      }
    })
    return () => {
      current = false
    }
  }, [range, revision])
  const books = data?.range === range && data.revision === revision ? data.books : undefined
  const rows = useMemo(
    () => attributeUsage(sessions, books?.flatMap((b) => b.lines) ?? []),
    [sessions, books]
  )
  const scope = (row: OfficeSession) => inScope(row, personId, projectId)
  const localGroups = groups.filter((g) => g.hostId === 'local')
  const scopedSessions = sessions.filter(scope)
  const scoped = rows.filter((r) => scope(r.session))
  const models = Array.from(new Set(scoped.flatMap(({ line }) => (line.model ? [line.model] : []))))
  const model = models.includes(chosenModel) ? chosenModel : ''
  const selected = scoped.filter(({ line }) => !model || line.model === model)
  const unreported = scopedSessions.length - scoped.length
  const count = selected.reduce((n, r) => n + r.line.tokens, 0)
  const work = useLedgerScope(localGroups, personId, projectId, range)
  return (
    <section
      aria-label="用量账本"
      className="min-w-0 space-y-3 text-xs leading-5 wrap-anywhere text-foreground"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-base font-semibold">用量账本</h3>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!books}
          onClick={() => reload((v) => v + 1)}
        >
          刷新用量
        </Button>
        <Button
          size="xs"
          type="button"
          variant="outline"
          onClick={() => {
            appStoreActions.openSettingsTarget({
              pane: 'stats',
              repoId: null,
              hostScope: { kind: 'local' }
            })
            appStoreActions.openSettingsPage()
          }}
        >
          用量统计设置
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {(['7d', '30d', '90d', 'all'] as const).map((r) => (
          <Button
            key={r}
            type="button"
            variant={r === range ? 'secondary' : 'ghost'}
            size="xs"
            aria-pressed={r === range}
            onClick={() => {
              setRange(r)
              setModel('')
            }}
          >
            {r === 'all' ? '全部时间' : `近${r.slice(0, -1)}天`}
          </Button>
        ))}
      </div>
      <div data-yo-ledger="pages" className="grid gap-3">
        <section className="min-w-0 space-y-2 rounded-md border p-3" aria-label="会话用量">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <GameArt name="cost" size={23} />
              会话用量
            </h4>
            {models.length > 0 && (
              <Select value={model || '*'} onValueChange={(id) => setModel(id === '*' ? '' : id)}>
                <SelectTrigger aria-label="全部会话模型" density="compact" className="max-w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent data-yo-palette="chat">
                  <SelectItem value="*">全部会话模型</SelectItem>
                  {models.map((id) => (
                    <SelectItem key={id} value={id}>
                      {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div role="status" className="space-y-1">
            <b className="text-sm tabular-nums">
              {usageSummary(books, selected.length, count, scopedSessions.length)}
            </b>
            {selected.length > 0 && unreported > 0 && (
              <p>另有 {unreported} 个会话查不到这段时间的用量，未计入。</p>
            )}
          </div>
          <p className="text-muted-foreground">
            按最后活跃时间筛选。词元（Token）按整段会话统计，换过模型的会话只列代表模型。
          </p>
        </section>
        <UsedVersions {...work} />
      </div>
      <ActivityCosts key={work.project} {...work} selected={selected} model={model} />
      <RunCosts key={revision} sessions={scopedSessions} since={work.since} model={model} />
      {books && (
        <details className="rounded-md border p-2" open={!selected.length}>
          <summary className="cursor-pointer font-medium">费用与数据来源</summary>
          <p className="py-1 text-muted-foreground">
            以下为本机已关联代码工作区的同期接口标价估算，可能不含员工文件夹，不随员工、项目或模型筛选。实际扣费以服务商账单为准，未按人摊派。
          </p>
          {books.map(({ source, note, summary }) => (
            <p key={source}>
              {engineName(source)} ·{' '}
              {summary &&
              summary.count > 0 &&
              summary.cost != null &&
              (source !== 'opencode' || summary.cost > 0)
                ? (summary.partial ? '部分估算 ' : '估算 ') + money(summary.cost)
                : '费用未知'}{' '}
              · {note}
            </p>
          ))}
          <p>
            可在“用量统计设置”中按需启用本机日志扫描，返回后刷新。缺失、无法归属或归属有冲突的记录不计入员工合计。
          </p>
        </details>
      )}
      <ul className="divide-y">
        {selected.map(({ session, line }) => (
          <li key={session.summary.sessionId} className="space-y-1 break-words py-2">
            <div className="flex flex-wrap justify-between gap-2 font-medium">
              <span>
                {session.bot.name} · {session.title}
              </span>
              <span className="tabular-nums">{amount(line.tokens)} 个词元</span>
            </div>
            <p>
              {engineName(session.summary.agent)} · {line.model || '模型未知'} · 输入{' '}
              {amount(line.input)} · 输出 {amount(line.output)} · 缓存 {amount(line.cache)}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
              <span>
                {new Date(line.lastActiveAt).toLocaleString(locale)} · 会话尾号{' '}
                {session.summary.sessionId.slice(-8)}
              </span>
              <Button type="button" size="xs" variant="outline" onClick={() => openSource(session)}>
                查看原会话
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
