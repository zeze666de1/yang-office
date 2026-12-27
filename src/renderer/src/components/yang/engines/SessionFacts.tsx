import { useIntlLocale } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { useBotChatTree } from '@/components/bots/use-bot-chat-tree'
import { openWorkspaceChatRow } from '@/components/bots/bot-session-open'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { StructuredRoomTools } from '@/components/native-chat/native-chat-view-types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { inScope, type OfficeSession } from '../../../../../shared/yang-engines/ledger'
import { isLeisureSession } from '../../../../../shared/yang-engines/leisure'
import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'
import { contextTokensFromUsage } from '../../../../../shared/agent-session/conversation-context/agent-session-context-usage'
import type { AgentSessionOptionsResult } from '../../../../../shared/agent-session/options/protocol/agent-session-options-result'
import { engineName, openSource, useOfficeSessions } from './use-office-sessions'

const stages = {
  active: '已设置',
  paused: '已暂停',
  blocked: '受阻',
  budgetLimited: '预算受限',
  usageLimited: '用量受限',
  complete: '已完成'
}
const status = { working: '执行中', attention: '等你处理', idle: '空闲' }
const provenance = {
  reported: '引擎报告',
  applied: '已应用',
  default: '默认',
  unknown: '未核实',
  dispatched: '待确认'
}

export function SessionFacts({ session }: { session?: StructuredRoomTools['session'] | null }) {
  const locale = useIntlLocale()
  const entries =
    session?.optionSnapshot.filter((x) => ['model', 'effort', 'interactionMode'].includes(x.id)) ??
    []
  const goal = session?.threadGoal?.goal
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="xs">
          运行详情
        </Button>
      </PopoverTrigger>
      <PopoverContent surface="session-facts" className="max-h-[65vh] w-72 break-words">
        {!session?.readCurrent ? (
          <p>请先选中同事并等会话同步。</p>
        ) : (
          <>
            {entries.map((entry) => {
              if (entry.kind.type !== 'select') {
                return null
              }
              const { choices, currentValue, reportedValue } = entry.kind
              const label =
                entry.id === 'model'
                  ? '下轮模型'
                  : entry.id === 'effort'
                    ? '下轮推理强度'
                    : '下轮模式'
              const value = choices.find((c) => c.value === currentValue)?.label || currentValue
              return (
                <div key={entry.id}>
                  <p>
                    {label} · {value || '未知'}（{provenance[entry.valueSource]}）
                  </p>
                  {reportedValue && <p>引擎最近报告 · {reportedValue}</p>}
                </div>
              )
            })}
            {!entries.length && <p>会话暂未提供模型和推理档位。</p>}
            <p>
              {goal
                ? `持续目标 · ${stages[goal.status]}，已用 ${goal.tokensUsed.toLocaleString(locale)} 个词元`
                : session.threadGoal?.hostChanges
                  ? '可以设置持续目标'
                  : '未提供可写目标'}
            </p>
            <p className="text-muted-foreground">目标计数只覆盖该目标。会话总用量请看算账房。</p>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

function OptionReport({ id }: { id: string }) {
  const locale = useIntlLocale()
  const [read, setRead] = useState<AgentSessionOptionsResult | null | 'error'>(null)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setRead(null)
    void callRuntimeRpc<AgentSessionOptionsResult>(
      { kind: 'local' },
      'agentSession.options',
      { sessionId: id },
      { signal: controller.signal, timeoutMs: 15000 }
    ).then(
      (data) => {
        if (!controller.signal.aborted) {
          setRead(data)
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setRead('error')
        }
      }
    )
    return () => controller.abort()
  }, [id, revision])
  const reload = (
    <Button type="button" size="xs" variant="ghost" onClick={() => refresh((n) => n + 1)}>
      重新读取
    </Button>
  )
  if (!read) {
    return <p role="status">正在读取会话…</p>
  }
  if (read === 'error') {
    return <p>暂时读不到会话设置。{reload}</p>
  }
  const { current, models, listedModelIds } = read
  const reported =
    current.fallbackModel ||
    current.reportedModel ||
    (current.confirmed?.includes('model') ? current.model : null)
  const effort =
    current.reportedEffort || (current.confirmed?.includes('effort') ? current.effort : null)
  const goal = (read.threadGoal || read.reportedThreadGoal)?.current
  const listed = models.filter((m) => m.id && listedModelIds?.includes(m.id))
  const context = read.contextUsage?.current.used
  return (
    <div className="space-y-1 rounded-md bg-muted/50 p-3 text-xs leading-5 wrap-anywhere">
      {read.sessionNeverStarted ? (
        <p>尚未开始执行</p>
      ) : !reported && !effort ? (
        <p>实际模型和推理强度未知，尚无引擎报告。</p>
      ) : (
        <p>
          引擎最近报告 · {reported || '模型未知'} · {effort || '推理强度未知'}（未必是本轮）
        </p>
      )}
      <p>
        下轮设置 · {current.model || '跟随默认'} · {current.effort || '未另设强度'}
      </p>
      <p>
        计划模式 ·{' '}
        {current.interactionMode === 'plan'
          ? '下一轮先规划'
          : current.interactionMode === 'default'
            ? '可在会话中切换'
            : '未提供切换'}
      </p>
      <p>
        持续目标 ·{' '}
        {read.threadGoal ? '可在原会话管理' : read.reportedThreadGoal ? '由引擎管理' : '未提供'}
      </p>
      {goal && (
        <p>
          {stages[goal.status]} · {goal.objective} · 已用 {goal.tokensUsed.toLocaleString(locale)}{' '}
          个词元
        </p>
      )}
      {/* ACP can report only window occupancy, with zero placeholders for response counts. */}
      {context?.kind === 'estimate' && context.usage.outputTokens === 0 && (
        <p>
          上下文占用约 {contextTokensFromUsage(context.usage).toLocaleString(locale)} 个词元。
          本轮输入和输出用量未知。
        </p>
      )}
      {context?.kind === 'estimate' && context.usage.outputTokens > 0 && (
        <p>
          最近一次主回复 · 输入 {context.usage.inputTokens.toLocaleString(locale)}，输出{' '}
          {context.usage.outputTokens.toLocaleString(locale)} 个词元（缓存另计，用于估算上下文占用）
        </p>
      )}
      {!read.sessionNeverStarted && (!context || context.kind === 'unknown') && (
        <p>最近一次主回复用量未知</p>
      )}
      {context?.kind === 'percentage' && <p>上下文占用 · {context.percentage}%</p>}
      {context?.kind === 'report' && (
        <p>
          上下文占用 · {context.model && context.model !== 'unknown' && `${context.model} · `}
          {context.percentage}%
        </p>
      )}
      <details>
        <summary className="cursor-pointer">
          {listed.length ? `引擎确认的可选模型与强度（${listed.length}）` : '查看模型与强度说明'}
        </summary>
        {!listed.length && <p>引擎尚未返回确认清单，可打开上方模型选择器查看候选项。</p>}
        {listed.map((model) => (
          <p key={model.id}>
            {model.label} ·{' '}
            {model.levelVariants
              ? '强度随模型切换'
              : (model.chatEfforts ?? model.efforts).map((e) => e.label).join('、') || '未列出强度'}
          </p>
        ))}
      </details>
      {reload}
    </div>
  )
}

function SessionRow({ row }: { row: OfficeSession }) {
  const locale = useIntlLocale()
  const [expanded, setExpanded] = useState(false)
  const { summary, live } = row
  const state = !live
    ? '状态待同步'
    : summary.sleptAt
      ? '已休眠'
      : summary.status
        ? status[summary.status]
        : '等待首条消息'
  return (
    <li className="space-y-1 break-words py-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span>
          {row.title} · 会话引擎 {engineName(summary.agent)} · {state}
        </span>
        <div className="flex gap-1">
          <Button
            type="button"
            size="xs"
            variant="outline"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '收起' : '核对运行设置'}
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => openSource(row)}>
            回到原会话
          </Button>
        </div>
      </div>
      <p className="text-muted-foreground">
        {new Date(summary.updatedAt).toLocaleString(locale)} · 会话尾号{' '}
        {summary.sessionId.slice(-8)}
      </p>
      {expanded && (
        <OptionReport
          key={JSON.stringify([
            summary.sessionId,
            summary.providerSession?.id,
            summary.agent,
            summary.status,
            summary.model,
            summary.fallbackModel,
            summary.effort,
            summary.interactionMode
          ])}
          id={summary.sessionId}
        />
      )}
    </li>
  )
}

export function EmployeeSessions({
  personId,
  projectId
}: {
  personId: string
  projectId?: string
}) {
  const locale = useIntlLocale()
  const { sessions, people } = useOfficeSessions()
  const owner = projectId ? null : (people.find((person) => person.id === personId) ?? null)
  // A reset Home leaves the live status feed on restart. The host's chat tree keeps it.
  const { chats } = useBotChatTree(owner)
  const history = chats.filter(
    (chat) =>
      chat.closed &&
      chat.origin === 'side' &&
      !chat.person &&
      !chat.homeOf &&
      !chat.run &&
      !isBotGroupMemberSession(chat.chatId) &&
      !isLeisureSession(chat.chatId)
  )
  const closed = new Set(history.map((chat) => chat.chatId))
  const rows = sessions
    .filter((row) => inScope(row, personId, projectId) && !closed.has(row.summary.sessionId))
    .sort((a, b) => Number(b.home) - Number(a.home))
  const [all, setAll] = useState(false)
  return (
    <div className="space-y-1 text-xs">
      <h4 className="text-sm font-medium">
        {projectId ? '项目中的会话' : '员工会话'} · {rows.length + history.length}
      </h4>
      {rows.length + history.length === 0 ? (
        <p className="text-muted-foreground">尚未收到匹配的会话记录。</p>
      ) : (
        <ul className="divide-y">
          {rows.slice(0, all ? undefined : 4).map((row) => (
            <SessionRow key={row.summary.sessionId} row={row} />
          ))}
        </ul>
      )}
      {rows.length > 4 && (
        <Button type="button" size="xs" variant="ghost" onClick={() => setAll(!all)}>
          {all ? '收起' : '查看全部会话'}
        </Button>
      )}
      {owner && history.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1">已结束的会话 · {history.length}</summary>
          <ul className="divide-y">
            {history.map((chat) => (
              <li key={chat.chatId} className="space-y-1 break-words py-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span>{chat.title}</span>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => openWorkspaceChatRow(owner, chat)}
                  >
                    查看历史
                  </Button>
                </div>
                <p className="text-muted-foreground">
                  {new Date(chat.lastActiveAt).toLocaleString(locale)} · 会话尾号{' '}
                  {chat.chatId.slice(-8)}
                </p>
                {chat.preview && <p>{chat.preview}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
