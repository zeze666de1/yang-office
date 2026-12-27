import type { Delivery } from '../../../../../shared/yang-deliveries'
import { frozenDelivery } from '../chat/delivery-sources'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { originalVersion } from './brief'
import { crewInstruction, managerDecision } from './decision'
import type { WorkOrder } from './model'
import { clauses } from './repair-approval'
import { uniqueSeatName } from './seat-replies'
import { identifiedTurn } from './wiring-evidence'

// replyRange excludes native handoff and mail pointers. Reuse the saved
// envelope only when both views describe the very same speech and outcome.
export function seatRow(row: SessionRow) {
  const { turn, post } = row
  const saved = post.turns.find((t) => t.operationId === turn.operationId)
  if (saved === turn) {
    return row
  }
  if (
    !saved ||
    saved.botId !== turn.botId ||
    saved.sessionId !== turn.sessionId ||
    saved.botName !== turn.botName ||
    saved.mailbox !== turn.mailbox ||
    saved.outcome !== turn.outcome ||
    saved.answer !== turn.answer ||
    (saved.reply !== turn.reply && !(saved.reply === null && turn.reply === undefined)) ||
    saved.continuedBy !== turn.continuedBy ||
    saved.openerKeepsTurn !== turn.openerKeepsTurn ||
    !!saved.error !== !!turn.error ||
    !!saved.failure !== !!turn.failure ||
    saved.revoked !== turn.revoked ||
    (turn.handedOff && JSON.stringify(turn.handedOff) !== JSON.stringify(saved.handedOff)) ||
    (turn.mailed && JSON.stringify(turn.mailed) !== JSON.stringify(saved.mailed)) ||
    JSON.stringify(turn.workerDispatchIds ?? []) !== JSON.stringify(saved.workerDispatchIds ?? [])
  ) {
    throw new Error('工务原帖和回复的身份、内容或状态不一致，请刷新后核对。')
  }
  return { ...row, turn: saved }
}

// A mention or a forwarded link alone is not a native handoff. The caller has already
// checked group, topic, original request and the current member session for each row.
export function handedTo(from: SessionRow, { post, turn }: SessionRow) {
  const sender = from.turn
  return (
    identifiedTurn(sender) &&
    sender.handedOff?.includes(turn.botId) &&
    post.id === `handoff:${sender.operationId}:${turn.botId}` &&
    post.sequence > from.post.sequence &&
    post.author.kind === 'bot' &&
    post.author.id === sender.botId &&
    post.requester?.id === sender.botId &&
    post.mentioned &&
    !post.fromItems &&
    !post.fromReports &&
    !post.answeredBy &&
    !post.triggeredBy &&
    !post.requester.told &&
    post.turns.length === 1 &&
    post.turns[0].operationId === turn.operationId &&
    turn.sessionId &&
    !turn.revoked
  )
}

export const compact = (s: string) => s.replace(/\s+/g, '')

export function references(order: WorkOrder, title: string) {
  const layout = compact(originalVersion(order.target) ?? '')
  const revision = `第${order.revision}版`
  return (line: string) => {
    const text = compact(line)
    const id = /^工务?单(?:\x60?([a-zA-Z0-9-]+)\x60?)?(?:修订)?(第\d+版)$/.exec(text)
    return id
      ? (!id[1] || id[1] === order.id) && id[2] === revision
      : text === layout || text === compact(title) + layout
  }
}

// Match the actual relay of the producer's single installation sheet. Its title
// cannot carry a different recipient, a withdrawal or an additional condition.
function verifiedKit(
  order: WorkOrder,
  row: SessionRow,
  company: Company,
  files: readonly Delivery[],
  line: string
) {
  const reference =
    /^\[([^\]\r\n]+)\]\(([a-z]:[\\/][^)]+\.json)\)\s*(?:六|6)(?:个)?字段(?:核对|回读)?一致$/i.exec(
      line
    )
  if (!reference) {
    return false
  }
  const [, label, original] = reference
  const title = /^([\p{L}]{2,20}?)?(?:工位|桌椅)?(?:安装单|清单)$/u.exec(compact(label))
  if (!title || (title[1] && !uniqueSeatName(order, company, title[1]))) {
    return false
  }
  return !!frozenDelivery(files, {
    room: row.room,
    person: row.turn.botId,
    operation: row.turn.operationId,
    author: row.turn.botName,
    original
  })
}

export function accepted(
  order: WorkOrder,
  row: SessionRow,
  user: SessionRow,
  files: readonly Delivery[],
  company: Company
) {
  const [first, ...lines] = clauses(row, order)
  if (!first || !crewInstruction(first, 'engineering', []) || !handedTo(row, user)) {
    return false
  }
  const exact = references(order, order.target.label.split(' · ')[0])
  let trial = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const words = compact(line)
    if (exact(line)) {
      continue
    }
    if (verifiedKit(order, row, company, files, line)) {
      continue
    }
    const person = /^[@＠]([^\s，,：:]+)\s+/.exec(line)?.[1]
    if (
      person === user.turn.botName &&
      /^请?在?(?:新工位)?(?:安装|落位|实装)后(?:本人|亲自)?(?:试走|试用|试坐|走动|入座|起身)(?:[、和及与](?:入座|起身|试走|走动|试坐))*$/.test(
        words.slice(person.length + 1)
      )
    ) {
      trial = true
      continue
    }
    if (
      trial &&
      /^(?:如有|如遇|若有|遇到)(?:冲突|碰撞)$/.test(words) &&
      /^(?:先|立即)?停用(?:新增|新设|新装)(?:工位|桌椅)$/.test(compact(lines[i + 1] ?? ''))
    ) {
      i++
      continue
    }
    if (
      !/^(?:按(?:共用|原有)摆法)?(?:独立|单独)(?:增设|新增)(?:一套)?$/.test(words) &&
      !/^保留(?:原座|原位|原座位|原工位)(?:、(?:空席|空位))?(?:和|与|及)通道$/.test(words) &&
      !(
        trial &&
        /^(?:入座|起身|试走|核对原(?:同事)?座位(?:及|和|与)通道|回(?:本|原)群(?:报告|回报|反馈)结果(?:并(?:点名|请)总经理(?:收验|验收))?)$/.test(
          words
        )
      )
    ) {
      return false
    }
  }
  return trial
}

// A fresh decision after a trial request is never silently treated as an empty
// read. Check the new approval, same installation sheet and actual return to
// the installer. Handling a blocked status does not certify a successful trial.
export function confirmedAgain(
  order: WorkOrder,
  row: SessionRow,
  engineer: SessionRow,
  company: Company,
  files: readonly Delivery[]
) {
  const [decision, ...lines] = clauses(row, order)
  const scope = { kind: 'seat', revision: order.revision, beneficiary: [], people: [] }
  // A bare address names the recipient only. The decision before it still
  // needs to stand on its own, including all conditions or later corrections.
  const tail = lines.at(-1) ?? decision
  const address = tail && /(?:^|\s+)[@＠]([^\s]+)$/.exec(tail)
  if (address && address[1] === engineer.turn.botName) {
    const prior = [decision, ...lines].slice(0, -1)
    return (
      managerDecision(
        [...prior, tail.slice(0, address.index)].join('。'),
        order.target.label,
        scope
      ) === 'approve'
    )
  }
  if (!decision || managerDecision(decision, order.target.label, scope) !== 'approve') {
    return false
  }
  let linked = false
  let delegated = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const words = compact(line)
    if (verifiedKit(order, row, company, files, line)) {
      linked = true
      continue
    }
    const mention = /^[@＠]([^\s，,：:]+)\s+/.exec(line)?.[1]
    if (
      mention === engineer.turn.botName &&
      /^请?(?:按(?:本次|本单)(?:明确)?批准)?(?:核对|核实|复核)(?:工务间|本单|原群)?回执$/.test(
        words.slice(mention.length + 1)
      )
    ) {
      delegated = true
      continue
    }
    const user =
      /^(?:安装|落位|实装)后(?:再)?(?:点名|请|由)([\p{L}]{2,20}?)(?:本人)?(?:试用|试坐|复试)$/u.exec(
        words
      )?.[1]
    if (user && uniqueSeatName(order, company, user)) {
      continue
    }
    if (
      /^(?:若|如)(?:仍)?(?:卡在|显示)(?:经理|总经理)研判中$/.test(words) &&
      /^(?:直接)?(?:回报|报告)(?:我|总经理)(?:处理|核对)$/.test(compact(lines[i + 1] ?? ''))
    ) {
      i++
      continue
    }
    if (
      !/^已(?:核实|核对|复核)(?:原群|本单)?(?:审批|设计选型|生产交件|工务接手|[、和及与])+(?:记录|回执)?$/.test(
        words
      ) &&
      !/^(?:落实|安排)(?:独立|单独)(?:新增|增设)(?:一套)?工位$/.test(words) &&
      !/^(?:先查现场|先核对现场|避免重复安装|防止重复安装)$/.test(words) &&
      !/^(?:目前|当前)?(?:尚)?未完成(?:现场)?(?:验收|复试|试用)$/.test(words)
    ) {
      return false
    }
  }
  return linked && delegated
}
