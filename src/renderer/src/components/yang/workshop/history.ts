import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalToolCallLifecycle } from '../../../../../shared/agent-session/journal/agent-journal-tool-call-lifecycle'
import {
  botGroupTurnReplyText,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { mcpToolIdentity } from '../../../../../shared/native-chat/tools/native-chat-tool-identity'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { discoveryText } from '../../../../../shared/yang-discovery'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Shortcut } from './preferences'

const date = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})
export const dayOf = (stamp: number) => date.format(stamp)
export type SessionRow = {
  room: string
  post: BotGroupMessage
  turn: BotGroupTurn
  answer: string | null
}
export type StaffProposal = { record: SessionRow; excerpt: string; appearance: boolean }
const kinds = ['技能', '插件', '主机服务', '个人服务', '连接器', '发现'] as const
export type WorkshopItem = Shortcut & {
  proposal?: StaffProposal
  kind: (typeof kinds)[number]
  detail: string
  personId?: string
  source: string
  description?: string
  candidates?: string[]
  icon?: string
  key?: string
  skillFile?: string
  server?: string
  unavailable?: boolean
  needsOwner?: boolean
  report?: SessionRow
  adopted: boolean
  retired?: boolean
  called?: boolean
  history?: WorkRecord[]
}
export type WorkRecord = SessionRow & {
  files: Delivery[]
  calls: ReturnType<typeof toolsIn>
  trial: boolean
}

export type RoomSource = Pick<BotGroupTranscript, 'replies'> & {
  group: Pick<BotGroupTranscript['group'], 'id'>
  messages: readonly BotGroupMessage[]
}

export function roomRows(data: RoomSource | null, id?: string): SessionRow[] {
  if (!data || !id) {
    return []
  }
  const replies = new Map(data.replies?.map(({ turn }) => [turn.operationId, turn]))
  const rows = new Map<string, SessionRow>()
  for (const post of data.messages) {
    if ((post.threadId ?? post.groupId) !== id || post.groupId !== data.group.id) {
      continue
    }
    for (const saved of post.turns) {
      const turn = replies.get(saved.operationId) ?? saved
      if (
        saved.revoked ||
        turn.revoked ||
        turn.botId !== saved.botId ||
        turn.sessionId !== saved.sessionId
      ) {
        continue
      }
      rows.set(turn.operationId, {
        room: id,
        post,
        turn,
        answer: botGroupTurnReplyText(turn.reply, turn.answer)
      })
    }
  }
  return [...rows.values()].toReversed()
}

// A manual report must come from the engineering department. A named automation
// also carries its own assigned author, independently of today's department roster.
export function isDiscoveryReport({ post, turn, answer }: SessionRow, engineer: boolean) {
  if (
    !answer ||
    turn.error ||
    (turn.outcome && turn.outcome !== 'success') ||
    post.text.includes('【试用单 ')
  ) {
    return false
  }
  const run = post.automationRun
  return run
    ? /发现岗.*(早报|简报|晨报)/.test(run.automation.name) &&
        (run.automation.bot ? run.automation.bot.botId === turn.botId : engineer)
    : engineer && /发现岗/.test(post.text) && /简报|今天能帮|省哪一步|晨报|早报/.test(post.text)
}

export function discoveries(rows: SessionRow[], engineers: ReadonlySet<string>): WorkshopItem[] {
  return rows.flatMap((report): WorkshopItem[] => {
    const { post, turn, answer, room } = report
    if (!answer || !isDiscoveryReport(report, engineers.has(turn.botId))) {
      return []
    }
    const run = post.automationRun
    const stamp = dayOf(post.createdAt)
    const source = run?.trigger === 'scheduled' ? '定时任务' : run ? '手动运行' : '群内交办'
    const missing = /尚未出|未出稿|还没出|简报未出|暂无简报|未找到.{0,10}简报/.test(answer)
    const none = /暂无合适|没有合适|无合适|没有可推荐|无合格新增/.test(answer)
    return [
      {
        id: `report:${englishTextHash(JSON.stringify([room, turn.operationId]))}`,
        station: 'discovery',
        kind: '发现',
        title: `${stamp} · 发现岗 #${post.sequence}`,
        detail: missing ? '回帖提到缺稿' : none ? '回帖提到暂无合适项' : '查看回帖',
        unavailable: missing || none,
        description: discoveryText(answer),
        source: `群内回帖 · ${source} · ${turn.botName}`,
        personId: turn.botId,
        report,
        adopted: false
      }
    ]
  })
}

export function trialTag(item: Shortcut) {
  if (item.id.startsWith('retired:')) {
    return `【试用单 ${item.id.slice(8)}】`
  }
  return `【试用单 ${englishTextHash(item.id)}】`
}

const trialPattern = new RegExp(
  `【试用单 ([0-9a-f]{8})】 (?:试用|借用)(${kinds.join('|')})「([^」\\r\\n]{1,160})」`,
  'u'
)

// A former trial stays readable when the original catalog entry disappears.
function retiredItems(current: WorkshopItem[], rows: SessionRow[]) {
  const tags = new Set(current.map((item) => trialTag(item)))
  const retired: WorkshopItem[] = []
  for (const { post } of rows) {
    const match = trialPattern.exec(post.text)
    if (!match) {
      continue
    }
    const [, id, label, title] = match
    const kind = kinds.find((name) => name === label)
    const tag = `【试用单 ${id}】`
    if (!kind || tags.has(tag)) {
      continue
    }
    tags.add(tag)
    retired.push({
      id: `retired:${id}`,
      title,
      kind,
      station:
        kind === '技能' || kind === '插件' ? 'gear' : kind === '发现' ? 'discovery' : 'wiring',
      source: '原群试用记录',
      detail: '未在当前目录找到',
      retired: true,
      unavailable: true,
      adopted: false
    })
  }
  return retired
}

export function trialRows(rows: SessionRow[]) {
  return rows.filter(
    ({ post }) =>
      post.author.kind === 'owner' && !post.automationRun && trialPattern.test(post.text)
  )
}

export function toolsIn(items: readonly AgentJournalRenderItem[]) {
  return items.flatMap(({ itemId, body }) => {
    if (body.kind !== 'tool-call') {
      return []
    }
    const mcp = mcpToolIdentity(body.name, body.mcpIdentity)
    const state = agentJournalToolCallLifecycle(body)
    const server =
      body.mcpIdentity?.server ?? (mcp ? /^mcp__([^\s]+?)__/.exec(body.name)?.[1] : undefined)
    const status =
      state === 'completed' && (body.exitCode == null || body.exitCode === 0)
        ? '完成'
        : state === 'running'
          ? '执行中'
          : state === 'interrupted'
            ? '中断'
            : body.endedAs === 'unverifiable'
              ? '结果待核'
              : '失败'
    return [{ itemId, name: mcp ? `${mcp.server} · ${mcp.tool}` : body.name, server, status }]
  })
}

export function withHistory(
  items: WorkshopItem[],
  rows: SessionRow[],
  files: readonly Delivery[],
  details: ReadonlyMap<string, AgentJournalRenderItem[]>,
  selectedId?: string
): WorkshopItem[] {
  const past = trialRows(rows)
  const trials = new Set(past)
  const serverCounts = new Map<string, number>()
  for (const item of items) {
    if (item.server) {
      serverCounts.set(item.server, (serverCounts.get(item.server) ?? 0) + 1)
    }
  }
  const facts = rows.map((row) => {
    const { operationId, botId, frozenItems } = row.turn
    const journal = frozenItems?.length ? frozenItems : (details.get(operationId) ?? [])
    const calls = toolsIn(journal)
    const evidence = files.filter(
      (file) =>
        file.room === row.room &&
        file.person === botId &&
        (file.operation === operationId || file.operation.startsWith(`${operationId}#`))
    )
    return { row, calls, evidence, mark: trials.has(row) ? trialPattern.exec(row.post.text) : null }
  })
  return [...items, ...retiredItems(items, past)].map((item) => {
    const tag = trialTag(item)
    const history: WorkRecord[] = []
    let called = false
    for (const { row, calls, evidence, mark } of facts) {
      const trial =
        !!mark && mark[0].startsWith(tag) && mark[2] === item.kind && mark[3] === item.title
      const same =
        row.turn.botId === selectedId && item.server && serverCounts.get(item.server) === 1
      const matching = same ? calls.filter((c) => c.server === item.server) : []
      if (matching.some((c) => c.status === '完成')) {
        called = true
      }
      if (trial || matching.length || item.report === row) {
        history.push({ ...row, trial, files: evidence, calls: trial ? calls : matching })
      }
    }
    const adopted = history.some((entry) => entry.files.some((file) => file.adopted != null))
    return history.length ? { ...item, history, adopted, called } : item
  })
}
