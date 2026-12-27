import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { managerDecision } from './decision'
import { workTag, type WorkOrder, type WorkReceipt } from './model'
import { noteRepairTrial } from './repair-trial'
import {
  identifiedTurn,
  peerReadEnvelope,
  questionEnvelope,
  readPeerAnswer,
  receivedQuestion,
  silentMail
} from './wiring-evidence'

// This permission is about source in the designated working copy. It does not authorize a
// deployment, installation or retest. A later edition is judged on its own original request.
export function sourceOnly(order: WorkOrder) {
  const posted = order.posted
  return (
    order.target.kind === 'software' &&
    !!posted &&
    order.receipts.some(
      (r) =>
        r.role === 'manager' &&
        r.revision === order.revision &&
        r.botId === posted.botId &&
        r.sessionId === posted.sessionId &&
        r.operationId === posted.operationId &&
        r.action === 'approve' &&
        r.repairScope === 'source'
    )
  )
}

export function clauses(row: SessionRow, order: WorkOrder) {
  return (row.answer ?? '')
    .replace(workTag(order), '')
    .replace(/\*\*/g, '')
    .split(/[。！!，,；;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function directQuestion(from: SessionRow, to: SessionRow) {
  return identifiedTurn(from.turn) && nativeQuestion(from, to)
}

// A sender can still be working while a peer has already answered. Callers that
// need a completed sender (including all approvals above) use directQuestion.
export function nativeQuestion(from: SessionRow, to: SessionRow) {
  return identifiedTurn(to.turn) && questionEnvelope(from, to)
}

function handoff(line: string, recipient: string) {
  return (
    !!recipient &&
    line.endsWith(recipient) &&
    /^已(?:在|于)?(?:原|本)?(?:群|话题|项目群)?(?:交接|交给|交由|转交|交|安排)(?:给)?[@＠]?\s*$/.test(
      line.slice(0, -recipient.length)
    )
  )
}

const copy =
  /^(?:范围)?(?:仅|只)?(?:限于?|在)(?:指定|本机|本地|原|当前|本次|工作|隔离|测试|项目)*(?:副本|工作区|隔离项目|测试项目)(?:内|中)?(?:进行)?(?:核修|修复|维修|修改|处理)?$/
const noRelease =
  /^(?:不|不得|禁止|请勿|不要)(?:正式|对外)?(?:发布|上线|部署|安装)(?:(?:或|和|、)(?:上线|发布|部署|安装))*$/
const preserve =
  /^(?:(?:旧|原|历史)(?:记录|原件|消息)(?:不|不得)(?:重发|改动|覆盖)|(?:不|禁止|不得|请勿)(?:改动?|动|碰|触碰|修改|接触)(?:正式|生产)(?:资料|数据|档案|环境))$/
const afterDelivery =
  /^(?:交件|交付|修复完成|完成修复)后(?:再)?(?:请|由|交|交给|交由)?(?:质量|质审|审计|质检|验收)(?:与审计|与质量)?(?:部|部门|同事|总监)?(?:独立)?(?:复验|核验|复测|复核|验收)$/

function copyTask(line: string, name: string) {
  const start = line.indexOf(`${name}在`)
  if (start === -1 || !handoff(line.slice(0, start + name.length), name)) {
    return false
  }
  const task = /^(在.*?(?:副本|工作区)(?:内|中)?)(.+)$/.exec(line.slice(start + name.length))
  if (!task || !copy.test(task[1])) {
    return false
  }
  const steps = task[2].split(/、|并且?|和|及|与/)
  return (
    steps.some((step) => /^(?:核修|修复)$/.test(step)) &&
    steps.every((step) =>
      /^(?:复现|核修|修复|(?:按原(?:路径|路线|入口))?(?:双倍率|多倍率)?(?:复试|复测|验证))$/.test(
        step
      )
    )
  )
}

function designTask(line: string, name: string) {
  return (
    line.startsWith(name) &&
    /^(?:同步|同时)?(?:核对|复核|检查)(?:图像|画面|界面|动作)(?:[和与及、](?:图像|画面|界面|动作))*$/.test(
      line.slice(name.length)
    )
  )
}

function limitedApproval(
  order: WorkOrder,
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[],
  engineers: SessionRow[]
) {
  const row = rows[0]
  const answer = row.answer?.replace(/([。！!])（推理模型[：:][\w.-]+）/g, '$1') ?? null
  const [first, ...rest] = clauses({ ...row, answer }, order)
  if (
    !first ||
    managerDecision(first, undefined, {
      kind: 'software',
      revision: order.revision,
      beneficiary: [],
      people: []
    }) !== 'approve'
  ) {
    return false
  }
  const assigned = (role: WorkReceipt['role']) =>
    rows.flatMap((r, i) => {
      const { botId, botName } = r.turn
      if (receipts[i].role !== role || !botName || !receivedQuestion(row, r)) {
        return []
      }
      const unique = company.people.every(
        (p) => p.id === botId || (p.name !== botName && p.nativeName !== botName)
      )
      return unique ? [botName] : []
    })
  const works = assigned('engineering')
  const design = assigned('design')
  const job = (s: string) => works.some((name) => copyTask(s, name))
  const scoped = rest.some(job)
  return (
    (scoped || (engineers.length > 0 && rest.some((s) => copy.test(s)))) &&
    rest.every(
      (s) =>
        copy.test(s) ||
        noRelease.test(s) ||
        preserve.test(s) ||
        afterDelivery.test(s) ||
        engineers.some((e) => handoff(s, e.turn.botName)) ||
        job(s) ||
        (scoped && design.some((name) => designTask(s, name)))
    )
  )
}

// An answer to an engineering question may restate the permitted evidence and pending
// checks. Require a positive reference to the unchanged scope or a real QA handoff.
// Unknown clauses, including preconditions and changes of decision, remain review.
const unchanged =
  /^(?:范围|权限|材料范围|核修范围)(?:仍|依然|继续)(?:仅|只)?限(?:于)?(?:原|指定|原有|本机|本地|当前|隔离)+(?:副本|项目|工作区)$/
const noExtra =
  /^(?:目前|当前)?(?:没有|无|暂无)(?:另获授权|已获准|获准)?可(?:补入|补充|增加|提供)的(?:材料|资料|文件)$/
const sourceReport =
  /^(?:可|请|应)?(?:依|依据|按|基于|根据)(?:已有|现有|冻结|原有)*(?:补丁|差分|差异|材料)(?:交付?|提交|提供)(?:可核验的|可核对的)?(?:源码|源代码)(?:修订|变更|补丁|差分)(?:或(?:说明|明确|列明)(?:缺口|不足))?$/
const evidence =
  /^(?:注明|写明|列明|说明)?(?:既有|现有|原始|冻结)?(?:补丁|差分|差异|材料)来源$|^未(?:整树应用|应用|安装|部署|发布|上线|实测(?:原入口|原路径)?|复验)$/
const pending =
  /^(?:原入口|原路径|真实|实际|普通|空回(?:复)?|读回|撤批|否决|回执|阻断|整单|和|与|及|的|、)+(?:均|都)?(?:列为|记为|仍)?(?:待验|待复验|待测)$/

function scopeReply(lines: string[], reviewers: string[]) {
  const qa = (s: string) =>
    reviewers.some(
      (name) =>
        /(?:独立)?(?:复验|复核|复测)$/.test(s) &&
        handoff(s.replace(/(?:独立)?(?:复验|复核|复测)$/, ''), name)
    )
  if (!lines.some((s) => unchanged.test(s) || qa(s))) {
    return false
  }
  return lines.every(
    (s) =>
      unchanged.test(s) ||
      qa(s) ||
      noExtra.test(s) ||
      sourceReport.test(s) ||
      pending.test(s) ||
      s.split('、').every((part) => evidence.test(part)) ||
      /^(?:片段|本次|源码)(?:实测|复测)(?:与|和|、)(?:同版)?(?:历史|原有)?(?:对照|记录)(?:分列|分开记录)$/.test(
        s
      ) ||
      /^(?:未测|未验证|未复验)(?:的)?(?:项目|项)?不(?:写成|算作|记为|视为)通过$/.test(s) ||
      /^(?:不必|无需)(?:等候?|等待)(?:补件|补充材料)$/.test(s) ||
      /^(?:由)?(?:我|本人)(?:收齐|汇总)后(?:回群|回复|反馈|回报)$/.test(s)
  )
}

// A read may send a follow-up to the same peer, or join the preceding read.
// Neither is a new decision. Require both sides of the native mail exchange.
function followUpRead(rows: SessionRow[], result: WorkReceipt[], i: number) {
  const row = rows[i]
  const { post, turn } = row
  if (row.answer || !peerReadEnvelope(rows[0], rows, post, turn)) {
    return false
  }
  if (turn.openerKeepsTurn && !turn.outcome && !turn.mailed?.length) {
    const prior = result.slice(0, i).findLastIndex((r) => r.role === 'manager')
    return (
      prior > 0 &&
      result[prior].action === 'note' &&
      !!rows[prior].post.answeredBy &&
      identifiedTurn(rows[prior].turn)
    )
  }
  return (
    identifiedTurn(turn) &&
    !turn.openerKeepsTurn &&
    turn.mailed?.length === 1 &&
    turn.mailed[0] === post.answeredBy?.id &&
    rows.some((r) => r.turn.botId === post.answeredBy?.id && receivedQuestion(row, r))
  )
}

export function repairReceipts(
  order: WorkOrder,
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[],
  deliveries: readonly Delivery[]
) {
  const root = rows[0]
  const first = receipts[0]
  if (
    order.target.kind !== 'software' ||
    order.intent !== 'repair' ||
    !root ||
    !first ||
    first.role !== 'manager' ||
    first.action !== 'review' ||
    root.post.id !== order.posted?.postId ||
    !identifiedTurn(root.turn)
  ) {
    return receipts
  }
  const engineers = rows.filter(
    (r, i) => receipts[i].role === 'engineering' && directQuestion(root, r)
  )
  if (!limitedApproval(order, company, rows, receipts, engineers)) {
    return receipts
  }
  const result = [...receipts]
  result[0] = { ...first, action: 'approve', repairScope: 'source' }
  const sameEngineer = (r: SessionRow) =>
    engineers.some(
      (e) =>
        e.turn.botId === r.turn.botId &&
        e.turn.sessionId === r.turn.sessionId &&
        e.post.sequence < r.post.sequence
    )
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const receipt = receipts[i]
    if (receipt.action !== 'review') {
      continue
    }
    if (receipt.role === 'manager' && followUpRead(rows, result, i)) {
      result[i] = { ...receipt, action: 'note' }
      continue
    }
    if (!identifiedTurn(row.turn)) {
      continue
    }
    if (receipt.role === 'manager' && !row.turn.reply && row.turn.answer) {
      // A missing or revoked follow-up cannot reuse a question the manager already answered.
      const prior = rows.slice(0, i)
      const answered = prior.findLastIndex(
        (r) => r.turn.botId === row.turn.botId && r.post.requester?.id === row.post.requester?.id
      )
      const last = prior
        .slice(answered + 1)
        .findLast(
          (r) =>
            r.turn.botId === row.post.requester?.id && !r.post.answeredBy && !r.post.requester?.told
        )
      if (!last || !sameEngineer(last) || !directQuestion(last, row)) {
        continue
      }
      const qa = company.people
        .filter((p) => p.profile.departmentId === 'qa' && row.turn.mailed?.includes(p.id))
        .map((p) => p.nativeName || p.name)
      if (scopeReply(clauses(row, order), qa)) {
        result[i] = { ...receipt, action: 'note' }
      }
    } else if (sameEngineer(row) && !row.answer && silentMail(row.post, row.turn)) {
      const requester = row.post.requester
      const read = rows.some((r) => sameEngineer(r) && readPeerAnswer(r, rows, row.post, row.turn))
      const last = result
        .slice(0, i)
        .findLastIndex((r) => r.role === 'manager' || r.botId === row.turn.botId)
      const told =
        requester?.told &&
        requester.id === first.botId &&
        !row.post.answeredBy &&
        last > 0 &&
        result[last].role === 'manager' &&
        result[last].action === 'note' &&
        rows[last].post.requester?.id === row.turn.botId &&
        rows[last].turn.answer
      if (read || told) {
        result[i] = { ...receipt, action: 'note' }
      }
    }
  }
  noteRepairTrial(company, rows, result, deliveries, sameEngineer)
  return result
}
