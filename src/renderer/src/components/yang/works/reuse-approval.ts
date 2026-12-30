import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { deskKit, originalVersion } from './brief'
import { managerDecision } from './decision'
import { clearInstruction, handoffStep, type Scope } from './instructions'
import type { WorkOrder, WorkReceipt } from './model'
import { clauses } from './repair-approval'
import { accepted, compact, confirmedAgain, handedTo, references } from './reuse-evidence'
import { reuseMail } from './reuse-mail'
import { beneficiaryNames, uniqueSeatName } from './seat-replies'
import { identifiedTurn } from './wiring-evidence'

// Only the sizes and directions actually given in the original proposal. A revision
// changing the proposal must be confirmed on its own merits.
function dimensions(description: string) {
  const words = compact(description)
  const sizes = [...words.matchAll(/(宽[\d.]+%、高[\d.]+%)（(原方向|镜像)）/g)]
  const offset = /椅子相对桌子(居中|[上下左右\d.%、]+)。$/.exec(words)?.[1]
  if (sizes.length !== 2 || !offset) {
    return []
  }
  const [desk, chair] = sizes
  return [
    `桌${desk[1]}`,
    `椅${chair[1]}`,
    desk[2] === chair[2] ? `保持${desk[2]}` : '',
    `椅子相对桌子${offset}`
  ]
}

// A standing escalation rule for other, structural changes is not a condition
// attached to installing the extra seat. Never strip a bare pause or a request for approval.
function escalation(rule: string, next?: string) {
  return (
    /^(?:仅|只有)?(?:涉及|发生)(?:底层|底层架构|底层结构)(?:实质)?(?:改变|变更|改动)才暂停(?:相关|相应)(?:改造|变更|改动)$/.test(
      rule
    ) &&
    !!next &&
    /^(?:附|带|写明)(?:上)?影响(?:及|与|和)(?:还原|恢复|回退)(?:方案|办法)(?:报|请|交)(?:老板|本人)(?:决定|拍板)$/.test(
      next
    )
  )
}

// Check each assignment against the people in the actual handoff. Quoted examples
// of a department's response cannot be used as its receipt, or as an approval.
function assignment(line: string, scope: Scope, production?: string, works?: string) {
  if (/^[@＠]/.test(line)) {
    return handoffStep(line, scope)
  }
  const words = compact(line)
  const peer =
    /^(?:再|并)?(?:在(?:本|原)(?:群|话题))?(?:点名|请|交给)(.+?)(接续|接手|安装|施工)$/.exec(words)
  if (peer) {
    return peer[1] === (/安装|施工/.test(peer[2]) ? works : production)
  }
  if (production && words.startsWith(production)) {
    return /^(?:负责)?(?:核对|核实|确认)(?:适配|型号|尺寸)$/.test(words.slice(production.length))
  }
  const trial = /^(?:完工|安装|实装)(?:后)?(?:请|由)(.+?)本人(?:试用|试坐|复试)$/.exec(words)
  if (trial) {
    return scope.beneficiary.includes(trial[1])
  }
  return (
    clearInstruction(line, scope) ||
    handoffStep(line, scope) ||
    /^(?:独笔|独立|独自|本人)?(?:写入|制作|交付)(?:原单|本单|工单)(?:指定的?)?(?:JSON|清单)$/i.test(
      words
    ) ||
    /^(?:以|用|附)(?:本机)?(?:绝对路径|原件)链接(?:交件|交付)$/.test(words) ||
    /^(?:工务|工程)部?接手后回复[“「"](?:工务|工程)部?已接手(?:工位|桌椅)(?:安装|施工)[”」"]$/.test(
      words
    ) ||
    /^(?:核验|核对|检查)(?:原有?)?(?:座位|工位)(?:及|和|与)(?:通道|走道)后(?:点名|请)(?:总经理|我)(?:收验|验收)$/.test(
      words
    ) ||
    /^(?:常规|日常)(?:问题|事务|维修)由我(?:统筹|处理)$/.test(words)
  )
}

function approved(
  order: WorkOrder,
  root: SessionRow,
  company: Company,
  design: string,
  production?: string,
  works?: string
) {
  const [decision, ...lines] = clauses(root, order)
  const title = order.target.label.split(' · ')[0]
  const who = beneficiaryNames(order, company)
  const scope: Scope = {
    kind: 'seat',
    revision: order.revision,
    people: [design],
    beneficiary: [...who],
    handoffs: [design]
  }
  if (!decision || managerDecision(decision, order.target.label, scope) !== 'approve') {
    return false
  }
  const exact = references(order, title)
  const pattern = dimensions(order.description)
  const path = /\n本群项目目录\s*·\s*\x60([^\x60\r\n]+)\x60\s*$/.exec(root.post.text)?.[1]
  let assigned = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const text = compact(line)
    if (escalation(text, lines[i + 1] && compact(lines[i + 1]))) {
      i++
      continue
    }
    if (exact(line) || /^(?:分别)?按(?:原|本|工)单(?:执行|办理|施工)$/.test(text)) {
      continue
    }
    const person =
      /^(?:仅|只)?(?:为|给)([\p{L}]{2,20}?)(?:独立|单独)?(?:增设|新增|加)(?:一|1)套(?:工位|桌椅)$/u.exec(
        text
      )?.[1] ??
      /^(?:完工|安装|实装)(?:后)?(?:请|由)([\p{L}]{2,20}?)本人(?:试用|试坐|复试)$/u.exec(text)?.[1]
    if (person && (who.has(person) || uniqueSeatName(order, company, person))) {
      scope.beneficiary = [...who, person]
      continue
    }
    if (
      pattern.includes(text.replace(/([上下左右])移/g, '$1')) ||
      text
        .split('、')
        .every((v) =>
          /^(?:不(?:搬|移动)(?:原有?)?(?:桌|桌椅)|不占(?:现有)?(?:空席|空位)|保留(?:走道|通道))$/.test(
            v
          )
        ) ||
      (path && /^项目目录\s*\x60([^\x60\r\n]+)\x60$/.exec(line)?.[1] === path)
    ) {
      continue
    }
    if (!assignment(line, scope, production, works)) {
      return false
    }
    assigned ||= /^[@＠]/.test(line)
  }
  return assigned
}

export function reuseReceipts(
  order: WorkOrder,
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[],
  deliveries: readonly Delivery[]
) {
  const root = rows[0]
  const first = receipts[0]
  const { target } = order
  if (
    !root ||
    !first ||
    order.intent !== 'expand' ||
    order.scope !== 'part' ||
    target.kind !== 'seat' ||
    !target.version ||
    !order.seatReuse ||
    first.role !== 'manager' ||
    root.post.id !== order.posted?.postId ||
    !identifiedTurn(root.turn)
  ) {
    return receipts
  }
  const header = root.post.text.split('\n')
  if (
    !header[0].endsWith(` · ${target.label}`) ||
    !header[1]?.endsWith(` · ${originalVersion(target)}`) ||
    !header.includes(JSON.stringify(deskKit(order))) ||
    !root.post.text.includes(order.description)
  ) {
    return receipts
  }
  const next = (source: SessionRow | undefined, role: WorkReceipt['role']) =>
    source && rows.find((row, i) => receipts[i].role === role && handedTo(source, row))
  const design = next(root, 'design')
  const production = next(design, 'production')
  const worker = next(production, 'engineering')
  const user = next(worker, 'user')
  const result = [...receipts]
  if (
    first.action === 'review' &&
    design &&
    approved(
      order,
      root,
      company,
      design.turn.botName,
      production?.turn.botName,
      worker?.turn.botName
    )
  ) {
    result[0] = { ...first, action: 'approve' }
  }
  if (production && worker && user && user.turn.botId === target.botId) {
    const index = rows.indexOf(worker)
    const receipt = receipts[index]
    const source = receipts[rows.indexOf(production)]
    const files = deliveries.filter((f) => source.deliveryIds.includes(f.id))
    if (
      receipt.action === 'review' &&
      identifiedTurn(worker.turn) &&
      source.action === 'deliver' &&
      files.length &&
      accepted(order, worker, user, files, company)
    ) {
      result[index] = { ...receipt, action: 'build' }
    }
    // Follow actual return handoffs in increasing post order, regardless of their
    // sequence numbers. Each decision and its subsequent installer reply stand alone.
    let from = user
    while (result[index].action === 'build') {
      const manager = next(from, 'manager')
      const returnTo = next(manager, 'engineering')
      if (
        !manager ||
        !returnTo ||
        returnTo.turn.botId !== worker.turn.botId ||
        returnTo.turn.sessionId !== worker.turn.sessionId
      ) {
        break
      }
      const i = rows.indexOf(manager)
      const decision = result[i]
      const earlier = result
        .slice(0, i)
        .findLast((r) => r.role === 'manager' && r.action !== 'note')
      if (
        decision.action === 'review' &&
        earlier?.action === 'approve' &&
        confirmedAgain(order, manager, returnTo, company, files)
      ) {
        result[i] = { ...decision, action: 'approve' }
      }
      from = returnTo
    }
  }
  return reuseMail(order, company, rows, result, deliveries)
}
