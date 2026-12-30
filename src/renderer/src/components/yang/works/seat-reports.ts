import * as rule from './instructions'

type Scope = rule.Scope

// These details may follow a decision. They never grant approval or prove a handoff.
export function seatDetail(line: string, scope?: Scope) {
  if (scope?.kind !== 'seat' || !scope.title) {
    return false
  }
  const text = line.replace(/\s+/g, '')
  // The order and the layout have independent revisions.
  if (scope.asked?.length) {
    const checked = /^工单(?:修订)?第(\d+)版、(.+?)布置第(\d+)版已(?:分别)?核对$/.exec(text)
    const extra = /^按(?:指定)?共用摆法为(.+?)(?:独立|单独)增设一套工位$/.exec(text)
    if (
      (checked &&
        Number(checked[1]) === scope.revision &&
        checked[2] === scope.title &&
        checked[3] === scope.layoutVersion) ||
      (extra && scope.beneficiary.includes(extra[1])) ||
      /^保留原桌、原座位、空席[及和与]通道$/.test(text) ||
      scope.asked.some((name) => text === `已在原话题交${name}制作唯一原件`) ||
      /^收到后由我核件并交工务安装$/.test(text) ||
      /^现场试用结果另行核实$/.test(text)
    ) {
      return true
    }
  }
  const checked = /^已(?:独立)?(?:核实|核对)工单(?:修订)?第(\d+)版、房间布置第(\d+)版$/.exec(text)
  const count = /^[一二两三四五六七八九十\d]+人[一二两三四五六七八九十\d]+席$/
  const target =
    /^批准仅?(?:为|给)(.{1,40}?)(?:新增|增设|增加)(?:一|1)套可还原的?桌椅$/.exec(text) ??
    /^(?:最后)?由(.{1,40}?)本人试用后?回传(?:结果)?$/.exec(text)
  return (
    (!!target && scope.beneficiary.includes(target[1])) ||
    (!!checked && Number(checked[1]) === scope.revision && checked[2] === scope.layoutVersion) ||
    (text.startsWith(scope.title) && count.test(text.slice(scope.title.length))) ||
    /^(?:无|没有)可借(?:空位|空席)$/.test(text) ||
    /^已在(?:原|本)群交给?设计部?核对(?:现有|原有)桌椅$/.test(text) ||
    /^待设计部?确认后依次交给?生产部?、工务部?办理$/.test(text) ||
    /^(?:本次|本单)?(?:仅限|只限)(?:本机|本地)(?:虚构|虚拟)室内布置$/.test(text) ||
    text.split('、').every((part) => /^不(?:改动?系统|采购|外发|代人?验收?)$/.test(part))
  )
}

// A verified peer follow-up can report a recorded approval without deciding again.
// Every clause must describe dispatch, the card or the outstanding on-site trial.
const delivery = /^生产交件(?:已核实并交给?工务(?:总监)?接手|与原生留版已核对一致)$/
const updates = [
  delivery,
  /^(?:当前|目前)?卡在工务间的?原群回执核对(?:环节)?$/,
  /^(?:但?工务间仍将设计、生产记为待核|尚未登记工务接手回执|(?:因此)?暂未进入现场安装)$/,
  /^(?:(?:按要求)?保留原单|待有新情况再核|不重复派工)$/
]

export function seatReport([first, ...rest]: string[], scope: Scope) {
  const recorded = /^(?:原|本)单已(?:正确)?记录施工批准$/.test(first)
  return scope.beneficiary.some((name) => {
    const seat = `${name}工位`
    if (!name || (!recorded && first !== `${seat}已批准施工`)) {
      return false
    }
    const trial = (s: string) =>
      /^现场安装[及与和](.+)本人试用尚?待确认$/.exec(s)?.[1] === name ||
      /^原[一二两三四五六七八九十\d]+席、通道[及与和](.+)本人试用均未验收$/.exec(s)?.[1] === name
    const link = `[${seat}.json](`
    return (
      rest.some((s) => delivery.test(s)) &&
      rest.some(trial) &&
      rest.every(
        (s) =>
          trial(s) ||
          updates.some((pattern) => pattern.test(s)) ||
          (s.startsWith(link) && !rule.hasDecisionText(s) && rule.handoffStep(s, scope))
      )
    )
  })
}
