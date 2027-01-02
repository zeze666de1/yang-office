import { deliveryLinks } from '../../../../../shared/yang-delivery-links'
import type { SessionRow } from '../workshop/history'
import type { WorkOrder, WorkReceipt } from './model'
import { seatPriority } from './brief'
import * as rule from './instructions'
import { pendingSeatCard, seatDetail, seatUpdate, preserveDraft } from './seat-reports'

export type Scope = rule.Scope & {
  survey?: { designer: string; request: string }
  approvalPosts?: ReadonlySet<number>
  productionLink?: string
}

// Only earlier receipts from this read can substantiate a report about the card.
export function seatFollowUp(prior: WorkReceipt[], rows: SessionRow[]) {
  const approvalPosts = new Set(
    prior.flatMap((r) =>
      r.role === 'manager' && r.action === 'approve' && r.sequence ? [r.sequence] : []
    )
  )
  const production = prior.findLast((r) => r.role === 'production')
  const source =
    production?.action === 'deliver' && production.deliveryIds.length === 1
      ? rows.find((r) => r.turn.operationId === production.operationId)
      : undefined
  const links = source ? deliveryLinks(source.turn) : []
  return {
    peerUpdate: true,
    approvalPosts,
    productionLink: links.length === 1 ? links[0].href : undefined
  }
}

function sentToWorks(text: string, scope: Scope) {
  return (
    !!scope.productionLink &&
    /^已(?:按|将|把)?(?:核对|核验|复核)(?:一致|通过|无误)的生产(?:交件|清单|原件)(?:转交|交给?|交由)工务(?:部|总监)?(?:接手|负责)?(?:安装|施工)$/.test(
      text
    )
  )
}

export function seatStep(line: string, scope: Scope) {
  return (
    rule.seatInstruction(line, scope) ||
    rule.handoffStep(line, scope) ||
    (scope.peerUpdate &&
      (rule.seatProgress(line, scope) || seatUpdate(line, scope) || sentToWorks(line, scope)))
  )
}

export function seatStatus(lines: string[], scope: Scope) {
  if (!scope.orderId || scope.kind !== 'seat' || !scope.peerUpdate) {
    return false
  }
  const { approvalPosts, productionLink } = scope
  if (!approvalPosts?.size) {
    return false
  }
  return scope.beneficiary.some((name) => {
    const seat = `${name}工位`
    const status = lines.map((line) => (line.startsWith(seat) ? line.slice(seat.length) : line))
    if (!status.some((s) => pendingSeatCard.test(s.replace(/\s/g, '')))) {
      return false
    }
    return status.every((part) => {
      const line = part.replace(/\s/g, '')
      const cited = /^第(\d+)(?:帖|条)已(?:记录|登记)(?:批准施工|同意开工)$/.exec(line)
      if (cited) {
        return approvalPosts.has(Number(cited[1]))
      }
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
      if (link) {
        const label = link[1].replace(/[｜|](?:生产)?(?:交件|交付)?原件$/, '')
        return link[2] === productionLink && label === `${seat}.json`
      }
      return (
        pendingSeatCard.test(line) ||
        /^(?:当前|目前)?卡在(?:总)?经理审批(?:状态|环节)$/.test(line) ||
        /^(?:但)?(?:后续)?(?:总)?经理回执(?:又|仍)?显示待复?核$/.test(line) ||
        /^(?:设计|生产|工务|、|和|及)+(?:三方)?回执(?:均|都)?已(?:到位|收齐)$/.test(line) ||
        /^已(?:核对|核验)(?:六|6)个?字段(?:及|与|和)(?:关联)?留版$/.test(line) ||
        /^(?:内容|字段)(?:一致|相符)$/.test(line) ||
        /^(?:目前|当前)?(?:未见|暂无)(?:安装|施工)完成记录$/.test(line) ||
        /^(?:原[一二两三四五六七八九十\d]+席|工具|通路|通道|、|和|及)+(?:仍|均)?待现场(?:复核|核验)$/.test(
          line
        ) ||
        (line.startsWith(name) && /^本人尚?未(?:试用|试坐)$/.test(line.slice(name.length))) ||
        /^不代(?:报|为确认)验收通过$/.test(line)
      )
    })
  })
}

// Only the original manager's own handoff to a designer on this ticket.
// A designer's account of the decision cannot grant approval.
export function seatSurvey(
  order: WorkOrder,
  root: SessionRow,
  assigned: SessionRow[],
  isDesign: (id: string) => boolean
) {
  if (order.intent !== 'expand' || order.seatReuse || order.target.kind !== 'seat') {
    return undefined
  }
  const { turn } = root
  const row = assigned.find(
    (r) =>
      r.turn.botId !== order.target.botId &&
      isDesign(r.turn.botId) &&
      r.post.id === `handoff:${turn.operationId}:${r.turn.botId}` &&
      r.post.author.kind === 'bot' &&
      r.post.author.id === turn.botId &&
      r.post.requester?.id === turn.botId &&
      turn.handedOff?.includes(r.turn.botId) &&
      r.turn.outcome === 'success' &&
      !r.turn.error &&
      !r.turn.failure &&
      r.turn.sessionId
  )
  return row ? { designer: row.turn.botName, request: order.description } : undefined
}

// Keep stock allocation, structural escalation and card status separate.
// Consume the whole branch, including what is on hold. Do not discard "才" or "暂停".
const stock =
  /^(?:先|优先)借用?闲置(?:座位|工位),(?:现场)?(?:确认|核实)(?:没有|无)(?:可用)?(?:闲座|空位|闲置工位)后?,才(?:允许|可)?(?:沿用(?:现有|原有)款式)?(?:增加|增设|补)一套(?:同款)?桌椅$/
const exception =
  /^(?:如|若)涉及底层(?:架构|结构)?变更,暂停该部分并报(?:告)?影响和(?:还原|回退)办法$/
const card = /^(?:如|若)工务接手后仍显示待复?核,在原单说明(?:具体)?卡点$/

export function seatPlan(steps: string[], scope: Scope) {
  const { survey, title, orderId, beneficiary, people } = scope
  if (
    scope.kind === 'seat' &&
    orderId &&
    scope.peerUpdate &&
    steps.every((s) => sentToWorks(s, scope))
  ) {
    return true
  }
  if (
    !survey ||
    !title ||
    !orderId ||
    scope.kind !== 'seat' ||
    !scope.handoffs?.includes(survey.designer)
  ) {
    return false
  }
  const words = steps.map((s) => s.replace(/\s/g, ''))
  const limit = /^仅限(.+?)的?固定工位$/.exec(words[0])?.[1]
  const target = beneficiary.find((n) => {
    const seat = `${title}${n}`
    if (!n || !limit?.endsWith(seat)) {
      return false
    }
    const dept = limit.slice(0, -seat.length)
    return !dept || (dept.endsWith('部') && survey.request.startsWith(dept + title))
  })
  const id = `工务单\x60${orderId}\x60`
  if (!target || !words.includes(id)) {
    return false
  }
  let delegated = false
  let checked = false
  for (let i = 1; i < words.length; i++) {
    const text = words[i]
    const pair = `${text},${words[i + 1]}`
    const brief = pair === seatPriority.replace('，', ',')
    if (!checked && !delegated && (brief || stock.test(`${pair},${words[i + 2]}`))) {
      checked = true
      i += brief ? 1 : 2
      continue
    }
    if (
      delegated &&
      (exception.test(pair) ||
        card.test(pair) ||
        /^(?:当前|目前)状态为已批准,待设计确认$/.test(pair))
    ) {
      i++
      continue
    }
    const occupied = /^(.+?)使用\d+号椅$/.exec(text)
    if (
      text === id ||
      text === '现有座位记录显示' ||
      (occupied &&
        !beneficiary.includes(occupied[1]) &&
        (people.includes(occupied[1]) || /^(?:总监|主管)$/.test(occupied[1]))) ||
      seatDetail(steps[i], scope, delegated, steps)
    ) {
      continue
    }
    if (/^[@＠]/.test(text)) {
      if (
        !checked ||
        !steps[i].slice(1).startsWith(`${survey.designer} `) ||
        !/^请先?接(?:手)?设计(?:环节)?$/.test(text.slice(1 + survey.designer.length))
      ) {
        return false
      }
      delegated = true
      continue
    }
    if (!delegated || !seatTask(steps[i], scope, target)) {
      return false
    }
  }
  return checked && delegated
}

// A named, native design handoff can be followed by a list of duties. Other
// clauses, including any new decision or restriction, still fail closed.
function seatTask(line: string, scope: Scope, target: string) {
  if (
    scope.projectDirectory &&
    line.replace(/^项目目录\s*/, '') === `\x60${scope.projectDirectory}\x60`
  ) {
    return true
  }
  const text = line.replace(/\s/g, '')
  if (
    /^(?:全程)?仅限楼内演练$|^不(?:实际)?采购、发货或签收$|^尚未安装(?:及试用验收)?$/.test(text)
  ) {
    return true
  }
  if (preserveDraft(text)) {
    return true
  }
  if (rule.hasDecisionText(text)) {
    return false
  }
  const list = text.replace(/^\d+[.、]/, '')
  const who = list !== text && scope.people.find((n) => n && list.startsWith(n))
  if (list !== text && !who) {
    return false
  }
  const job = who ? list.slice(who.length) : text
  const trial = /^(?:实际|现场)核对(.+)$/.exec(job)
  if (trial) {
    return !!scope.survey?.request
      .replaceAll(/共[用同]/g, '共')
      .includes(trial[1].replaceAll(/共[用同]/g, '共'))
  }
  const retain = /^保留(.+?)的原桌椅、工具[及和]通路$/.exec(job)
  if (retain) {
    return retain[1]
      .split(/[和与、]/)
      .every((n) => scope.people.includes(n) || /^(?:总监|主管)$/.test(n))
  }
  return (
    rule.clearInstruction(line, scope) ||
    rule.handoffStep(line, scope) ||
    job === `安排${target}本人从固定工位回本群` ||
    /^(?:核对|检查)(?:现有桌椅|闲置位置|人物图像|入座动作|适配|工单|布置版本|生产交件|、|和)+$/.test(
      job.replace(`核对${scope.title}`, '核对')
    ) ||
    /^(?:再|请)?(?:依次)?交接(?:以下)?工作$|^再交工务$|^无需重复点名$/.test(job) ||
    /^按原工单(?:指定的)?(?:六|6)个?字段(?:及原值)?$|^在本群项目目录新建一份\x60?\.json\x60?文件$/i.test(
      job
    ) ||
    /^(?:回读验证后)?用(?:Markdown)?本机绝对路径链接交件$/i.test(job) ||
    /^接手时回复“工务已接手工位安装”$|^负责工位绑定[与和]施工$|^回传试用结果(?:并点名我收尾)?$/.test(
      job
    )
  )
}
