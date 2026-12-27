import { useCallback, useMemo, useState } from 'react'
import { useBotGroupItems } from '@/components/bots/use-bot-group-items'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { useNow } from '@/lib/window-activity/use-now'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import { deliveryLinks, receiptLabel } from '../chat/room-receipts'
import type { Bot } from '../../../../../shared/bot-types'
import { botGroupSessionIds, type BotGroup } from '../../../../../shared/bots/bot-group'
import { botGroupActivity } from '../../../../../shared/bots/bot-group-status'
import { botItemInChats } from '../../../../../shared/bots/bot-item-groups'
import { botItemAssignee, type BotItemStatus } from '../../../../../shared/bots/bot-items'
import { groupHistory } from '../../../../../shared/yang-company/collaboration'
import { Choice, Problem, box, heading, hint, row } from './elements'

const itemStates: Record<BotItemStatus, string> = {
  planned: '计划中',
  working: '进行中',
  waiting: '等待中',
  needs_you: '待答',
  done: '已办结',
  canceled: '已取消'
}
const filter = { botIds: null, needsYou: false }
const chatStates = {
  working: '同事正在处理群消息',
  monitoring: '群里还有后台任务在运行',
  permission: '群聊进度待核对'
}

export type ProjectWorkNotice = { text: string; status: boolean } | null

export function projectWorkNotice(input: {
  blocked?: string | null
  ready: boolean
  progress: string
  accepted: boolean
  hasItems: boolean
}): ProjectWorkNotice {
  if (input.blocked) {
    return { text: `已阻断 · ${input.blocked}`, status: true }
  }
  if (!input.ready) {
    return {
      text: input.hasItems ? '仅显示已读事项，最新进度待核对。' : '当前成员的事项尚未全部核实。',
      status: false
    }
  }
  if (input.progress) {
    return { text: input.progress, status: false }
  }
  if (input.accepted && !input.hasItems) {
    return {
      text: '已收到原群接单回执，尚未读到原生事项节点，请回原群核对执行状态。',
      status: true
    }
  }
  if (!input.hasItems) {
    return { text: '暂无单独登记的事项。群聊记录见下方「交接与回复」。', status: false }
  }
  return null
}

export function useProjectWork(room: BotGroup, members: readonly Bot[]) {
  const clock = useNow(60_000)
  const sessionIds = useMemo(() => botGroupSessionIds([room, ...(room.threads ?? [])]), [room])
  const channel = useCallback(() => sessionIds, [sessionIds])
  const merged = useBotGroupItems(members, filter, clock, channel)
  const status = useAppStoreFields(['agentStatusByPaneKey', 'agentStatusEpoch'], (s) =>
    botGroupActivity(room, s.agentStatusByPaneKey, getAgentStatusEpochNow(s.agentStatusEpoch))
  )
  const items = merged.shown.filter(
    (item) => botItemInChats(item, sessionIds) && members.some((m) => m.id === item.owner.botId)
  )
  const ready =
    merged.ready && !merged.offline && !merged.failedRetry && members.length === room.members.length
  const busy = Boolean(
    status ||
    merged.working ||
    merged.needsYou ||
    items.some((i) => i.status !== 'done' && i.status !== 'canceled')
  )
  return { items, merged, status, ready, busy }
}

export function WorkList({
  work,
  accepted = false,
  blocked = null
}: {
  work: ReturnType<typeof useProjectWork>
  /** A native group receipt was verified, while the item reader has not exposed a work item yet. */
  accepted?: boolean
  /** A send or room read failed. Keep this explicit instead of presenting an empty list as success. */
  blocked?: string | null
}) {
  const { merged, items, ready, status } = work
  // A live group conversation need not have any dispatched work or registered items.
  const progress = [
    merged.working > 0 && `${merged.working} 项分工进行中`,
    merged.needsYou > 0 && `${merged.needsYou} 件事等你处理`
  ]
    .filter(Boolean)
    .join(' · ')
  const notice = projectWorkNotice({
    blocked,
    ready,
    progress,
    accepted,
    hasItems: items.length > 0
  })
  return (
    <section className={box}>
      <div className={row}>
        <h4 className={heading}>本群事项与分工</h4>
        {status && <span className={hint}>{chatStates[status]}</span>}
      </div>
      {merged.failedRetry && (
        <Button variant="outline" size="sm" onClick={merged.failedRetry}>
          重新读取事项
        </Button>
      )}
      {notice && (
        <p className={hint} {...(notice.status ? { role: 'status' } : {})}>
          {notice.text}
        </p>
      )}
      {items.map((item) => {
        const assignee = botItemAssignee(item)
        return (
          <div className="space-y-1 border-t pt-2" key={item.uid}>
            <div className={row}>
              <span className="text-xs font-semibold">{itemStates[item.status]}</span>
              <span className={hint}>
                {assignee.kind === 'owner'
                  ? '本人'
                  : assignee.name || item.owner.name || '原经办人'}{' '}
                · #{item.number}
              </span>
            </div>
            <p>{item.title}</p>
            {item.status === 'waiting' && item.wait?.text && (
              <p className={hint}>等待原因 · {item.wait.text}</p>
            )}
            {item.doneMeans && <p className={hint}>验收要求 · {item.doneMeans}</p>}
            {item.closeNote && <p className={hint}>结项说明 · {item.closeNote}</p>}
          </div>
        )
      })}
    </section>
  )
}

function RoomHistory({ room, threadId }: { room: BotGroup; threadId?: string }) {
  const [error, setError] = useState<string | null>(null)
  const { data, loadEarlier } = useBotGroupTranscript(room, threadId, true, setError)
  const [limit, setLimit] = useState(5)
  const [who, setWho] = useState('-')
  const [request, setRequest] = useState('-')
  const history = useMemo(
    () => (data ? groupHistory(data, room, threadId) : []),
    [data, room, threadId]
  )
  const people = new Map<string, string>()
  for (const entry of history) {
    if (!people.has(entry.botId)) {
      people.set(entry.botId, entry.name)
    }
  }
  const entries = history.filter(
    (entry) =>
      (who === '-' || entry.botId === who) && (request === '-' || entry.requestId === request)
  )
  return (
    <>
      <Problem message={error} />
      {history.length > 0 && (
        <div className={row}>
          <Choice
            label="查看经办人"
            value={who}
            options={[['-', '所有经办人'], ...people.entries()]}
            onChange={(v) => {
              setWho(v)
              setLimit(5)
            }}
          />
          <span className={hint}>已读记录中有 {entries.length} 条回合</span>
          {request !== '-' && (
            <Button size="xs" variant="outline" onClick={() => setRequest('-')}>
              返回全部委托
            </Button>
          )}
        </div>
      )}
      {!error && !entries.length && (
        <p className={hint}>{data ? '这一页未读到岗位回合。' : '正在核对原会话…'}</p>
      )}
      {entries.slice(0, limit).map((entry) => (
        <details key={entry.id} className="group border-t pt-2">
          <summary className="cursor-pointer text-xs font-medium leading-relaxed">
            {entry.via && `${entry.via} · `}
            {entry.from && `${entry.from} → `}
            {entry.name} · {receiptLabel(entry.turn)}
            {entry.workers > 0 && ` · ${entry.workers} 次原生派工`}
            {entry.answer && (
              <span className="mt-1 block truncate font-normal text-muted-foreground group-open:hidden">
                {entry.answer}
              </span>
            )}
          </summary>
          <p className="scrollbar-sleek mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed">
            {entry.answer || '请在原群查看执行记录。'}
          </p>
          {request === '-' && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setRequest(entry.requestId)
                setWho('-')
                setLimit(5)
              }}
            >
              看这一单的交接
            </Button>
          )}
          {!entry.turn.revoked &&
            deliveryLinks(entry.turn).map(({ path }) => (
              <p className={hint} key={path}>
                原群文件 · {path}
              </p>
            ))}
        </details>
      ))}
      {entries.length > limit ? (
        <Button size="xs" variant="ghost" onClick={() => setLimit(limit + 10)}>
          更多回执
        </Button>
      ) : (
        data?.hasEarlier && (
          <Button size="xs" variant="ghost" onClick={loadEarlier}>
            读取更早记录
          </Button>
        )
      )}
    </>
  )
}

export function History({
  room,
  open,
  initialRoomId
}: {
  room: BotGroup
  open: (id: string) => void
  initialRoomId?: string
}) {
  const [selected, setSelected] = useState(initialRoomId ?? room.id)
  const thread = room.threads?.find((t) => t.id === selected)
  return (
    <section className={box}>
      <div className={row}>
        <h4 className={heading}>交接与回复</h4>
        <Button size="xs" variant="outline" onClick={() => open(thread?.id ?? room.id)}>
          回原会话取件
        </Button>
      </div>
      {!!room.threads?.length && (
        <Choice
          label="查看会话"
          value={thread?.id ?? room.id}
          onChange={setSelected}
          options={[
            [room.id, '项目主群'],
            ...room.threads.map((t, i): [string, string] => [t.id, t.title || `分支 ${i + 1}`])
          ]}
        />
      )}
      <RoomHistory key={thread?.id ?? room.id} room={room} threadId={thread?.id} />
    </section>
  )
}
