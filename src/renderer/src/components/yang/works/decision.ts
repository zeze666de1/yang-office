import * as rule from './instructions'
import { seatCrew, seatDetail, seatReference, seatReport, seatUpdate } from './seat-reports'
import { seatPlan, type Scope } from './seat-plan'

export { hasDecisionText } from './instructions'

type Decision = 'decline' | 'escalate' | 'approve' | 'review'

// "试用入座与撤回" names a feature. A separate "撤回批准" still takes precedence.
function statement(answer: string, scope?: Scope) {
  const text = answer
    .trim()
    .replace(/\*\*|^#+\s*/g, '')
    .replace(
      /((?:走动|入座|试用|安装|移动|复试|试装|落座|还原|验收|撤销)(?:、|与|和|及|并|或))撤回(?=(?:操作|情况|结果|测试|功能|流程|效果|路径|待[\p{L}]{1,12}(?:验证|核对|试用|复试))?(?:$|[。！!，,；;\s]))/gu,
      '$1还原'
    )
    .replace(
      /((?:试用|验收|复测|核对|验证|检查|测试|演示)(?:工位|布置|本单|现场)?)撤回(?=(?:操作|按钮|功能|结果|流程|效果|是否可用|是否有效)?(?:$|[。！!，,；;\s]))/g,
      '$1还原'
    )
  if (scope?.kind !== 'seat') {
    return text
  }
  // Restoring a specific room layout is a different operation from revoking the work order.
  return (
    text
      .replace(/([。！!])（推理模型[：:][\w.-]+）(?=\s|$)/g, '$1')
      .replace(/可撤回试摆(?=$|[。！!，,；;\s])/g, '可还原试摆')
      .replace(
        /(?:另)?有(?:可借|闲置)?(?:座位|工位|席|空位|空席)(?:就|则)?先借用?[，,]否则(?=(?:为|给))/g,
        '先借空位，没有空位才加一套，'
      )
      .replace(
        /(?:可|支持)?撤回(?:至|到|[时后](?:恢复|还原))第\s*(\d+)\s*版(?:布置|布局)?(的(?:操作|步骤))?(?=均|待|$|[。！!，,；;\s])/g,
        (original, version, feature) =>
          version === scope.layoutVersion && (feature || /^(?:可|支持|撤回[时后])/.test(original))
            ? `恢复原布置${feature ?? ''}`
            : original
      )
      .replace(/(?:可|能|支持)撤回(?=试装|的?工位|的?桌椅|的?布置)/g, '可还原')
      // Only the physical remedy for an obstruction. Retain any following change of decision.
      .replace(
        /(^|[。！!，,；;\n])\s*(?:若|如(?:果)?|一旦)(?:安装后|试摆后)?(?:挡路|(?:影响|阻碍|妨碍)(?:通行|通道|原有?工位)(?:或原有?工位)?)[，,]\s*(?:则|就)?(?:仅|只)(?:撤回|撤除|移除)(?:本次)?新增的?(?:一套)?桌椅(?=\s*(?:$|[。！!，,；;\n]))/g,
        '$1恢复原布置'
      )
      .replace(/((?:项目|工程)目录)暂无((?:座位|工位|布局)图)/g, '$1缺少$2')
  )
}

function otherVersion(words: string, scope?: Scope) {
  if (!scope) {
    return false
  }
  // A named layout and the generic room layout have a version separate from the work order.
  const seat = scope.kind === 'seat'
  const title =
    seat && scope.title ? `${scope.title}布置` : scope.kind === 'tool' && scope.roomTitle
  const room = title || (seat && scope.roomTitle)
  const lines = seat && scope.orderId ? splitSteps(words) : [words]
  return lines.some((line) => {
    const checked = seatReference(line, scope)
    if (checked !== undefined) {
      return !checked
    }
    return [...line.matchAll(/第\s*(\d+)\s*版/g)].some((match) => {
      const before = line.slice(0, match.index).trimEnd()
      const prefix = before.replace(/\s+布置$/, '布置')
      const layout = (title && prefix.endsWith(title)) || (room && prefix.endsWith('房间布置'))
      return layout ? match[1] !== scope.layoutVersion : Number(match[1]) !== scope.revision
    })
  })
}

function approval(line: string, scope?: Scope) {
  const words = line.replace(/^(?:本次|我|已|现予|现在|现)?(?:正式)?/, '')
  const explicit =
    /^(?:批准(?:本(?:次|单|版))?(?:施工|申请|开工)?|同意(?:本(?:次|单|版))?(?:施工|开工)|准予施工)$/
  const subject = /^(?:批准|同意)(?:本(?:次|单|版))?(.*)$/.exec(words)?.[1] ?? ''
  return (
    explicit.test(words) ||
    ((!scope || scope.kind === 'seat') && /^(?:工位申请|加座|增设工位|新增工位)$/.test(subject)) ||
    ((!scope || scope.kind === 'software') &&
      /^(?:维修申请|维修|报修|修复|修复本问题|软件修复|修复故障)$/.test(subject)) ||
    ((!scope || scope.kind === 'tool') &&
      /^(?:现场|实际)?(?:工具|工位工具|原工具|快捷项)?(?:接入|接线|绑定)$/.test(subject))
  )
}

// A limited demonstration can acknowledge the handoff without authorizing a live change.
export function limitedWiring(answer: string) {
  const words = answer.replace(/[\s*]/g, '')
  return /(?:仅|只)(?:限于?|做|作|允许|批准|同意)?(?:本机|本轮|本次|本地|隔离档|现场)*(?:演练|交接|预演|模拟|说明|核对)|(?:不|未授权|请勿|不得|禁止|不要|暂缓)(?:执行|进行|做)?(?:实际|真实|现场|正式)?(?:工具)?(?:接线|接入|绑定)/.test(
    words
  )
}

function splitSteps(text: string) {
  return text
    .split(/[。！!，,；;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function managerDecision(answer: string, label?: string, scope?: Scope): Decision {
  const plain = statement(answer, scope)
  const words = label ? plain.replace(`「${label}」`, '') : plain
  const decision = words.replace(
    /^(?:总经理(?:批复|意见)?|工务审批|工务决定|审批结论|结论|决定|批复)[：:，,\s]+/,
    ''
  )
  const refusal =
    /(?:[不未]予?|拒绝|不能|取消|暂时不)(?:批准|同意|施工|动工|开工)|撤[回销]|[别勿禁停]止?(?:装|动|施工|开工)|驳回/
  if (refusal.test(decision)) {
    return 'decline'
  }
  if (otherVersion(decision, scope) || (scope?.kind === 'tool' && limitedWiring(decision))) {
    return 'review'
  }
  const escalation =
    /^(?:需(?:要)?|请|等|提交|提请|交给)(?:老板|本人|董事长)(?:确认|批准|审批|决定|拍板)(?:$|[。！!，,；;\s])/
  const consent =
    scope?.kind === 'seat' &&
    /^(?:需(?:要)?|请|等)(?:老板|董事长)同意(?:$|[。！!，,；;\s])/.test(decision)
  if (escalation.test(decision) || consent) {
    const pending = /待定|待核|不明|未知|不详|未定|尚未/.test(decision)
    return rule.changesDecision.test(decision) || pending ? 'review' : 'escalate'
  }
  const steps = splitSteps(scope?.survey ? decision.replace(/[：:](?=\s*仅限)/, '，') : decision)
  const index = steps.findIndex((line) => approval(line, scope))
  const before = steps.slice(0, index)
  if (index === -1 || before.some((s) => rule.changesDecision.test(s) || !rule.reason(s))) {
    return 'review'
  }
  let delegated = false
  for (const line of steps.slice(index + 1)) {
    delegated ||= !!scope?.handoffs?.some(
      (name) => line.startsWith(`@${name} `) || line.startsWith(`＠${name} `)
    )
    if (
      line !== steps[index] &&
      !seatDetail(line, scope, delegated, steps) &&
      !rule.clearInstruction(line, scope) &&
      !(delegated && scope?.kind === 'seat' && rule.handoffStep(line, scope))
    ) {
      return index === 0 && scope && seatPlan(steps.slice(1), scope) ? 'approve' : 'review'
    }
  }
  return 'approve'
}

// A report about the state of the receipt card cannot substitute for a decision or a trial.
export function seatReceiptReport(answer: string, scope: Scope, original?: string) {
  if (scope.kind !== 'seat') {
    return false
  }
  const words = statement(answer, scope)
  const link = /^\[([^\]\r\n]+)\]\(([^)\r\n]+)\)\s*/.exec(words)
  if (original && (!link || link[2] !== original)) {
    return false
  }
  const steps = splitSteps(original && link ? words.slice(link[0].length) : words)
  return scope.beneficiary.some((name) => {
    if (
      !name ||
      (link && ![`${name}工位.json｜原件`, `${name}工位.json｜交付原件`].includes(link[1]))
    ) {
      return false
    }
    const reports = steps.map((s) => s.replace(/\s+/g, '').replace(`${name}本人试用`, '本人试用'))
    const sync =
      /^(?:当前卡在(?:工务间尚未记入我的施工批准|工务单回执同步)|工务单仍卡在施工批准与工务接手回执登记)$/
    return (
      reports.some((s) => sync.test(s)) &&
      reports.every(
        (s) =>
          sync.test(s) ||
          /^(?:已核验|已核对通过并交工务办理|设计和生产均已入单)$/.test(s) ||
          /^(?:总经理批准与工务接手)?两栏(?:仍|均)显示待核$/.test(s) ||
          /^(?:安装及本人试用仍待核实|现场尚未开放安装|本人试用也未能进行)$/.test(s) ||
          /^(?:尚无安装、原座及通道检查、本人试用记录|本单暂不作竣工验收)$/.test(s)
      )
    )
  })
}

export function acceptsSeatInstall(answer: string, scope: Scope) {
  const [first, ...rest] = splitSteps(statement(answer, scope))
  return (
    !!first &&
    crewInstruction(first, 'engineering', [], false, scope) &&
    (!rest.length || seatReceiptReport(rest.join('。'), scope))
  )
}

export function progressOnly(answer: string, scope?: Scope) {
  const words = statement(answer, scope)
  const lines = splitSteps(words)
  if (!lines.length || otherVersion(words, scope)) {
    return false
  }
  if (rule.hasDecisionText(words)) {
    return scope?.kind === 'seat' && !!scope.peerUpdate && seatReport(lines, scope)
  }
  const ack =
    /^(?:已?收到|谢谢|辛苦了|知道了|好的|已结单|已交件|已留版|验收通过|已回传|已接手|收件完成|复核通过|已交付|请查收)$/
  return lines.every(
    (line) =>
      ack.test(line) ||
      (scope?.kind === 'seat' &&
        (rule.seatInstruction(line, scope) ||
          rule.handoffStep(line, scope) ||
          (scope.peerUpdate && (rule.seatProgress(line, scope) || seatUpdate(line, scope)))))
  )
}

export function repairReply(answer: string, hasFile: boolean) {
  // Asking the reviewer to call the manager back to the thread does not retract the edition.
  const handoff =
    /((?:核完|(?:复核|核对|复查|检查)后)[，,]?\s*请在原(?:话题|群)点名总经理)收回(?=[。！!]|$)/g
  const words = statement(answer).replace(handoff, '$1汇总')
  // A withdrawn edition may still include its original link for identification.
  const withdrawal =
    /撤[回销](?!按钮|功能|操作|记录|入口)|收回|作废|版本有误|交件有误|失效|(?:暂停|禁止|暂勿|不要|请勿|不可|不应)(?:使用|采用|安装|发布|上线|复试|验收)/
  if (withdrawal.test(words)) {
    return 'blocked'
  }
  if (!hasFile && /^(?:(?:已?收到|谢谢|辛苦了|知道了|好的)[。！!，,；;\s]*)+$/.test(words)) {
    return 'note'
  }
  return hasFile ? 'deliver' : 'review'
}

export function crewInstruction(
  answer: string,
  role: string,
  people: readonly string[],
  tool = false,
  scope?: Scope
) {
  let words = seatCrew(statement(answer, scope), role, scope)
  if (scope?.kind === 'seat' && role === 'design') {
    // A named desk/chair pair can be reversible without withdrawing the selection.
    words = words.replace(
      /(^|[。！!；;\n])\s*([^。！!，,；;\n]{1,40}?)工位(?:仅|只)?增设?一套可撤回的[\p{L}]{0,8}桌（desk）和[\p{L}]{0,8}椅（chair）(?=$|[。！!，,；;\n])/gu,
      (part, _, person) =>
        scope.beneficiary.includes(person) ? part.replace('一套可撤回', '一套可还原') : part
    )
  }
  if (scope?.kind === 'seat' && role === 'engineering' && scope.layoutVersion && scope.roomId) {
    // A contingency for restoring the layout does not cancel the handoff.
    const original = scope.layoutVersion
    words = words
      .replace(
        /(?:遇到?|出现)(?:冲突|碰撞)(?:立即|就)?撤回(?:本次)?(?:试摆|试装)[，,]\s*(?:恢复|还原)第\s*(\d+)\s*版/g,
        (part, version) => (version === original ? '冲突时还原布置' : part)
      )
      .replace(
        /(?:请)?现场先借(?:空席|空位|闲座)[，,]没有(?:空席|空位|闲座)(?=才|再)/g,
        '无可借空位'
      )
      .replace(/现场尚未(?:安装|试用)(?:或试用)?(?=[。！\s]|$)/g, '待现场操作')
      // Adoption happens after the trial and is not part of accepting the installation job.
      .replace(/([。！!，,；;\n])\s*尚未登记采用(?=[。！!\s]|$)/g, '$1待登记采用')
      .replace(
        /仅限([^\s，。]+)（([^）]+)）第\s*(\d+)\s*版的([^\s，。]+)/g,
        (part, title, id, version, person) =>
          title === scope.title &&
          id === scope.roomId &&
          version === original &&
          scope.beneficiary.includes(person)
            ? '限定本人原布置'
            : part
      )
  }
  const name = people.find(
    (person) => words.startsWith(`@${person}`) || words.startsWith(`＠${person}`)
  )
  if (name) {
    words = words.slice(name.length + 1).replace(/^[：:，,\s]+/, '')
  }
  if (tool) {
    // Only a test name or a feature in a list. Leave the surrounding instructions,
    // including an actual pause, refusal or change of scope, intact.
    words = words
      .replace(
        /(验证|检查|核实|核对|复测|测试|支持|、)停用(?:后|时)?(?:可)?回退(?=(?:功能|效果|操作|是否正常)?(?:$|[与及和、。！!，,；;\s]))/g,
        '$1恢复入口'
      )
      // Describing work not yet carried out is distinct from declining to take it on.
      .replace(
        /(?:尚)?未(?:实际|真实)?(?:接线|试用|改档|运行脚本)(?=$|[、。！!，,；;\s])/g,
        '待现场操作'
      )
      .replace(
        /不(?:新增物件|做新件|改底层|改原件|执行脚本|重跑)(?=$|[、。！!，,；;\s])/g,
        '保持原状'
      )
    if (
      limitedWiring(words) ||
      /[不未没]|仅(?:转|复述|引用|代)|并非|转交他人|改由|放弃|拒接|请示|有误|接错|其他工单|另[一个张]|先.+再接|后(?:再|才)?接手/.test(
        words
      )
    ) {
      return false
    }
  }
  if (
    otherVersion(words, scope) ||
    rule.changesDecision.test(words) ||
    /转述|转贴|转发|代为|据说|拒绝|未接|无法|没有|尚未|不接|待核对|待核实|待确认|需先|待定|先等|请示后|重新考虑|再议/.test(
      words
    )
  ) {
    return false
  }
  const first = words.split(/[。！!，,；;\n]/, 1)[0].trim()
  const wiring =
    /^(?:工务部?|工程部?|我|由我)?(?:已|确认)?(?:接手|接单|负责)(?:本单|本次|本版)?(?:的)?(?:工位|桌面)?(?:工具|快捷项|原工具)(?:接线|绑定|接入|安装|连接)$/
  const installation =
    /^(?:工务执行[：:]\s*安排工位|(?:工务部?|工程部?|我|由我)?(?:已|确认)?(?:接手|接单|安排|负责)(?:本单|本次|本版|这次)?(?:的)?(?:工位|桌椅)(?:安装|施工|布置|安排)?)$/
  const selection =
    /^(?:设计选型[：:]\s*desk\s*\+\s*chair|(?:设计部?|我)?(?:已)?(?:确认|选用|采用|沿用|确认选用|确认采用|确认沿用)(?:现有|原有|标准)(?:的)?(?:一套)?桌椅(?:方案)?)$/
  return role === 'engineering'
    ? (tool ? wiring : installation).test(first)
    : role === 'design' && selection.test(first)
}
