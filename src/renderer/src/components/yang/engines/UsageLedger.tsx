import { getIntlLocale } from '@/i18n/i18n'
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
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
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
import { ActivityCosts, UsedVersions, useLedgerScope, projectChoices } from './LedgerWork'
import { engineName, openSource, useOfficeSessions } from './use-office-sessions'

type Range = '7d' | '30d' | '90d' | 'all'
type Book = {
  source: UsageSource
  lines: UsageLine[]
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
      return { source, lines: [], note: '尚未启用用量统计' }
    }
    // Folder homes may have no Git worktree. Only exact provider session ids enter the ledger.
    // getRecentSessions already requests a throttled refresh. Read the summary from that cache.
    const recentSessions = await api.getRecentSessions({ scope: 'all', range, limit })
    const { summary, scanState } = await api.getSnapshot({ scope: 'orca', range, limit: 0 })
    if (!scanState.enabled) {
      return { source, lines: [], note: '统计已关闭' }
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
      note: state + (recentSessions.length === limit ? ` · 仅最近 ${limit} 个会话` : ''),
      summary: {
        cost: summary.estimatedCostUsd,
        partial: 'hasUnpricedModels' in summary && summary.hasUnpricedModels,
        count: summary.sessions
      }
    }
  } catch {
    return { source, lines: [], note: '读取失败，请稍后刷新' }
  }
}

function Filter({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: { id: string; name: string }[]
  onChange: (id: string) => void
}) {
  return (
    <Select value={value || '*'} onValueChange={(id) => onChange(id === '*' ? '' : id)}>
      <SelectTrigger aria-label={label} density="compact" className="max-w-full flex-1">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="*">{label}</SelectItem>
        {options.map(({ id, name }) => (
          <SelectItem key={id} value={id}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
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
            {new Date(run.at).toLocaleString(getIntlLocale())} · 任务尾号 {run.id.slice(-8)} ·{' '}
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

export function UsageLedger(props: UsageLedgerProps = {}) {
  return <LedgerView key={JSON.stringify([props.personId, props.projectId])} {...props} />
}

function LedgerView({ personId, projectId }: UsageLedgerProps) {
  const { sessions, people, groups } = useOfficeSessions()
  const [person, setPerson] = useState('')
  const [project, setProject] = useState('')
  const [model, setModel] = useState('')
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
  const scope = (row: (typeof sessions)[number]) =>
    inScope(row, personId || person, projectId || project)
  const localGroups = groups.filter((g) => g.hostId === 'local')
  const scoped = rows.filter((r) => scope(r.session))
  const models = Array.from(new Set(scoped.flatMap(({ line }) => (line.model ? [line.model] : []))))
  const selected = scoped.filter(({ line }) => !model || line.model === model)
  const unreported = sessions.filter(scope).length - scoped.length
  const count = selected.reduce((n, r) => n + r.line.tokens, 0)
  const name = people.find((p) => p.id === personId)?.name
  const room = projectId ? findBotGroupRoom(localGroups, projectId)?.group : null
  const work = useLedgerScope(localGroups, personId || person, projectId || project, range)
  return (
    <section
      aria-label="用量账本"
      className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs leading-5 text-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          用量账本{personId ? ` · ${name || '员工已离开'}` : ''}
          {projectId ? ` · ${room?.name || '原项目'}` : ''}
        </h3>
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
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {!personId && (
          <Filter
            label="全部员工"
            options={people.map((p) => ({ id: p.id, name: `${p.name} · ${p.id.slice(-5)}` }))}
            value={person}
            onChange={(id) => {
              setPerson(id)
              setModel('')
            }}
          />
        )}
        {!projectId && (
          <Filter
            label="全部项目和单聊"
            options={projectChoices(localGroups)}
            value={project}
            onChange={(id) => {
              setProject(id)
              setModel('')
            }}
          />
        )}
        <Filter
          label="全部会话模型"
          options={models.map((id) => ({ id, name: id }))}
          value={model}
          onChange={setModel}
        />
      </div>
      <div className="space-y-1 rounded-md bg-muted/50 p-3" role="status">
        <div className="text-sm font-medium tabular-nums">
          {!books
            ? '正在核对用量…'
            : selected.length
              ? `${amount(count)} 个词元 · ${selected.length} 个会话`
              : '暂无可归属用量'}
        </div>
        {books && unreported > 0 && <p>当前范围另有 {unreported} 个会话在所选期间未能匹配用量。</p>}
        <p className="text-muted-foreground">
          按最后活跃时间筛选会话。多轮或换过模型的会话按整段统计，模型是记录中的代表模型。词元是模型读写的计量单位。
        </p>
      </div>
      <UsedVersions {...work} />
      <ActivityCosts key={work.project} {...work} selected={selected} model={model} />
      <RunCosts key={revision} sessions={sessions.filter(scope)} since={work.since} model={model} />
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
                {new Date(line.lastActiveAt).toLocaleString(getIntlLocale())} · 会话尾号{' '}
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
