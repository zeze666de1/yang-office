import { hasDecisionText } from './instructions'
import type { WorkOrder } from './model'

// An exclusion must name only deployment steps. Do not drop a mixed denial
// ("no installation or repair") or turn a quotation into a decision.
const deploymentOnly =
  /(^|[。！!，,；;\r\n])\s*(?:未(?:批准|授权)|不(?:批准|含|包括|得)?|禁止)(?:安装|发布|上线|部署|正式施工)(?:[、及和或与](?:安装|发布|上线|部署|正式施工))*(?:许可)?(?=\s*(?:$|[。！!，,；;\r\n]))/g

function trialRequest(text: string) {
  const head =
    /^(?:我|现)?(?:批准|同意)(?:本(?:版|次|单)|(?:工务单)?第\s*(\d+)\s*版(?:工务单)?)(?:的)?(?:修复|报修)?申请[，,。；;：:\s]+/.exec(
      text
    )
  if (!head) {
    return
  }
  const scope =
    /^(?:(?:仅|只)?限于?|(?:只|仅)(?:允许|准)?在)(?:本机|本地|练习|测试|项目|的|独立|隔离|工作|指定)*副本(?:内|中)?(?:进行)?(?:修复|核修)(?:[，,]?(?:并|及|和|与)|[，,、])(?:对|在)?(?:实际|真实)?候选(?:包|版)?(?:上)?(?:进行)?(?:复试|复测)(?=$|[。！!，,；;\s])/.exec(
      text.slice(head[0].length)
    )
  if (!scope) {
    return
  }
  const tail = text.slice(head[0].length + scope[0].length)
  const rest = tail.replace(deploymentOnly, '$1')
  return rest === tail ? undefined : { version: head[1], rest }
}

export function refusalOrLimit(decision: string, kind?: string): 'decline' | 'review' | undefined {
  const refusal =
    /(?:[不未]予?|拒绝|不能|取消|暂时不)(?:批准|同意|施工|动工|开工)|撤[回销]|[别勿禁停]止?(?:装|动|施工|开工)|驳回/
  const trial = kind === 'software' ? trialRequest(decision) : undefined
  if (refusal.test(trial?.rest ?? decision)) {
    return 'decline'
  }
  return trial ? 'review' : undefined
}

export function copyTrialDecision(answer: string, revision: number) {
  const request = trialRequest(answer.replace(/\*\*/g, '').trim())
  if (!request || (request.version && Number(request.version) !== revision)) {
    return false
  }
  // Availability of a candidate gates its later trial, not the initial copy edit.
  const rest = request.rest.replace(/具备(?:实际)?候选(?:包|版)?试用条件后/g, '候选就绪后')
  return (
    !hasDecisionText(rest) &&
    !/[不未勿]|只读|只(?:做|能|许)?核查|待(?:复核|确认|[核定审批])|[须需]复核|[再先]报|另批|仍需|[须需]先|老板|请示|退件|返工|[仅只](?:复核|核查|限|许)|签批|引用|转发|据说|示例|原话|更改|变更|为准|方能|另等|生效|安装|发布|上线|部署|正式施工|改动前|(?:通过|复核|核实)后|先[核审]|才[办修]|再决定/.test(
      rest
    ) &&
    ![...rest.matchAll(/第\s*(\d+)\s*版/g)].some((m) => Number(m[1]) !== revision)
  )
}

// Limited decisions never authorize a released build, even after a later acknowledgment.
export function repairScope(order: WorkOrder) {
  const p = order.posted
  if (order.target.kind !== 'software' || !p) {
    return
  }
  const receipt = order.receipts.find(
    (r) =>
      r.role === 'manager' &&
      r.revision === order.revision &&
      r.botId === p.botId &&
      r.sessionId === p.sessionId &&
      r.operationId === p.operationId &&
      r.action === 'approve' &&
      r.repairScope === 'source'
  )
  return receipt?.candidateTrial ? 'candidate' : receipt?.repairScope
}

export function sourceOnly(order: WorkOrder) {
  return repairScope(order) === 'source'
}

export function permitsProof(
  order: WorkOrder,
  stage: NonNullable<WorkOrder['repairEvidence']>['stage']
) {
  const scope = repairScope(order)
  return !scope || stage === 'source' || (scope === 'candidate' && stage === 'candidate')
}
