import * as rule from './instructions'

type Scope = rule.Scope

// A schedule or a project path is only meaningful after an actual native delegation.
function seatSchedule(line: string, scope: Scope) {
  const text = line.replace(/\s+/g, '')
  if (rule.hasDecisionText(text)) {
    return false
  }
  const trial =
    /^(?:设计|选型)确认后(?:接续|安排)生产(?:制件|制作)、工务安装[及和与](.+?)本人试用$/.exec(text)
  const inspect =
    /^[@＠](.+?)请先?核对(?:现场)?(?:空位|工位|桌椅|现有桌椅|款式|人物动作|适配|[、及与和])+$/.exec(
      text
    )
  return (
    (inspect && scope.handoffs?.includes(inspect[1])) ||
    /^(?:并)?说明(?:借位|补位)(?:[或和]补位)?方案$/.test(text) ||
    /^项目目录沿用(?:本群|原群)原位置$/.test(text) ||
    (/^\x60[^\x60]+\x60$/.test(line) && line.slice(1, -1) === scope.projectDirectory) ||
    (trial && scope.beneficiary.includes(trial[1])) ||
    /^核验从工位返回(?:原|本)群(?:查阅|查看|对照)第\d+帖(?:[\p{L}]{1,6}稿|留版)(?:、对照第\d+帖留版)?(?:的完整操作)?$/u.test(
      text
    )
  )
}

const pending = /^(?:但)?(?:回执|卡片|原单|工务单)(?:目前|仍|还|依然)*(?:显示|标为|记为)待复?核$/
export { pending as pendingSeatCard }
const limit = /^(?:只|仅)(?:限于?|做|在)?(?:楼内|室内|本楼|本地)的?(?:试摆|演练|试装)$/

// Only peer progress, never a grant. Resolve the recipient before parsing the tasks.
export function seatUpdate(line: string, scope: Scope) {
  const text = line.replace(/\s/g, '')
  if (!scope.orderId || !scope.asked?.length || rule.hasDecisionText(text)) {
    return false
  }
  const trial =
    /^(?:待|等)?(?:工务|现场|回传|反馈|结果|安装|完成|后|再|安排|由)+(.+?)本人试(?:用|坐)$/.exec(
      text
    )
  if (trial) {
    return scope.beneficiary.includes(trial[1])
  }
  if (
    pending.test(text) ||
    /^(?:收件|交件|复核|核验)+后再?(?:转交|交给?)工务(?:安装|施工)$/.test(text)
  ) {
    return true
  }
  const job = text.replace(/^(?:现已|已)(?:在(?:原|本)群)?(?:转交|交给?|委托|安排|请)/, '')
  const to = scope.asked.find((name) => name && job.startsWith(name))
  if (!to || job === text) {
    return false
  }
  const task = scope.beneficiary.reduce(
    (s, n) => s.replace(`《${n}工位.json》`, '清单'),
    job.slice(to.length)
  )
  const step =
    /^(?:在原?项目目录)?(?:办理|负责)?(?:(?:核对|复核|检查)适配|(?:制作|生成)清单|安装|施工)$/
  return task.split(/[并再及与和、]/).every((part) => step.test(part))
}

export function preserveDraft(text: string) {
  return (
    /^不动项目房(?:[及和]|、不改)[\p{Script=Han}]{0,6}原稿$/u.test(text) &&
    !rule.hasDecisionText(text.slice(2))
  )
}

// Fold only complete inventory or trial clauses for the role that owns that step.
// A competing instruction still has to pass the ordinary refusal and change checks.
export function seatCrew(words: string, role: string, scope?: Scope) {
  if (scope?.kind !== 'seat' || !scope.orderId) {
    return words
  }
  if (
    /(?:老板|董事长)(?:同意|决定|批准|确认|拍板)|转达|引用|仅复述|退回|退件|拒接|[待未]批准|未获|改由|先[^。！？]+再(?:接手|选用)|(?:批准|同意|确认|复核)后(?:才|再)?(?:接手|选用|施工)/.test(
      words
    )
  ) {
    return ''
  }
  // Only site observations can be skipped. Never consume the lead choice or commitment.
  const room = `${scope.title}${scope.roomId}布置第${scope.layoutVersion}版`
  const kit = `第${scope.revision}版生产件与原单号、${scope.roomId}和`
  const parts = words.split(/([。！!，,；;\n])/)
  for (let i = 2; i < parts.length; i += 2) {
    const line = parts[i].replace(/\s/g, '')
    if (role === 'design' && /指定.+布置/.test(line)) {
      const spec = `工单第${scope.revision}版指定${room}`
      if (line !== `${spec}沿用desk、chair` && line !== `${spec}采用desk、chair`) {
        return ''
      }
      parts[i] = ''
    }
    const match = line.replace(/(?:原款|现有|原有|同款)桌椅(?:相符|一致)$/, '')
    if (
      line.includes('生产件与原单号') &&
      (match === line || !scope.beneficiary.some((n) => match === `${n}${kit}`))
    ) {
      return ''
    }
    const trial = /^(?:闲置数量、)?(.+?)(?:入座|落座)(?:对齐)?[和及]起身(?:无碰撞)?尚未实测$/.exec(
      line
    )
    const layout =
      /^(?:卡在读取|未取得)第(\d+)版(?:现场)?(?:布局|布置)(?:和动作回放|、核查闲置(?:整套|座位|工位)(?:这一步)?)?$/.exec(
        line
      )
    if (layout && layout[1] !== scope.layoutVersion) {
      return ''
    }
    const access =
      /^(?:当前)?会话(?:缺少|没有)(?:可用的|楼内|施工命令|页面|可见办公楼窗口|、|或)+$|^暂时?不能(?:现场)?试用$/
    if (
      layout ||
      (role === 'design' && preserveDraft(line)) ||
      (role === 'engineering' &&
        (line === '尚未登记施工批准状态' ||
          scope.beneficiary.some((n) => line === `${n}尚未绑定${scope.title}固定工位`))) ||
      (role === 'design' && trial && scope.beneficiary.includes(trial[1])) ||
      (role === 'engineering' && access.test(line))
    ) {
      parts[i] = ''
    }
  }
  words = parts.join('')
  if (role === 'design') {
    const missing = /(?:^|[。！!，,；;\n])\s*([^。！!，,；;\n]+?)尚无(?:本厅|本部门)?工位/.exec(
      words
    )
    if (missing && !scope.beneficiary.includes(missing[1])) {
      return ''
    }
    // Checking for reusable stock affects placement, not the choice of furniture.
    return words.replace(
      /([。！!，,；;\n])\s*(?:现场)?若无(?:其他)?闲置(?:座位|工位)[，,]\s*(?:再)?补一套同款(?:桌椅|\s*\x60desk\x60\s*和\s*\x60chair\x60)(?=\s*(?:$|[。！!，,；;\n]))/g,
      '$1无闲置则补同款桌椅'
    )
  }
  if (role === 'engineering') {
    // A future check of the installed result is not a condition on accepting the job.
    return words
      .replace(
        /([。！!，,；;\n])\s*(?:当前)?待现场(?:确认|核验)安装(?:结果|效果)(?:[及与和]([^。！!，,；;\n]+)本人试用)?(?=\s*(?:$|[。！!，,；;\n]))/g,
        (part, boundary, person) =>
          !person || scope.beneficiary.includes(person) ? boundary : part
      )
      .replace(/([。！!，,；;\n])\s*尚未(?:完成)?验收(?=\s*(?:$|[。！!，,；;\n]))/g, '$1')
  }
  return words
}

// Check a complete reference against the native order, not the other revision.
export function seatReference(line: string, scope: Scope) {
  if (!scope.orderId || scope.kind !== 'seat') {
    return
  }
  const text = line.replace(/\s+/g, '')
  const visit = /^卡在进入第(\d+)版现场核查闲置(?:工位|座位)(?:这一步)?$/.exec(text)
  if (visit) {
    return visit[1] === scope.layoutVersion
  }
  const checked = /^(?:已核对|[@＠](.+?)请接续)工(?:务)?单\x60([^\x60]+)\x60第(\d+)版$/.exec(text)
  if (checked) {
    return (
      (!checked[1] || !!scope.handoffs?.includes(checked[1])) &&
      checked[2] === scope.orderId &&
      Number(checked[3]) === scope.revision
    )
  }
  const layout =
    /^(?:依据总经理核对的)?([^\x60、]+?)(?:\x60([^\x60]+)\x60)?(?:布置(?:基准为)?第(\d+)版|第(\d+)版布置)$/.exec(
      text
    )
  if (layout) {
    return (
      (layout[1] === scope.title || (layout[1] === '房间' && !layout[2])) &&
      (!layout[2] || layout[2] === scope.roomId) &&
      (layout[3] ?? layout[4]) === scope.layoutVersion
    )
  }
  return undefined
}

// These details may follow a decision. They never grant approval or prove a handoff.
export function seatDetail(line: string, scope?: Scope, delegated = false, steps: string[] = []) {
  if (scope?.kind !== 'seat' || !scope.title) {
    return false
  }
  const text = line.replace(/\s+/g, '')
  if (scope.orderId && (scope.handoffs?.length || scope.asked?.length)) {
    const occupied = /^([^、]+?)[、和与]([^、]+?)的?原(?:座|工位)均已占用$/.exec(text)
    const missing = /^(.+?)(?:尚未分配|尚无)(?:本厅|本部门|固定)?工位$/.exec(text)
    if (
      (delegated && seatSchedule(line, scope)) ||
      seatReference(line, scope) ||
      (occupied &&
        occupied[1] !== occupied[2] &&
        occupied
          .slice(1)
          .every(
            (name) =>
              (scope.people.includes(name) ||
                (name === occupied[1] && /^(?:主管|总监)$/.test(name))) &&
              !scope.beneficiary.includes(name)
          )) ||
      (missing && scope.beneficiary.includes(missing[1])) ||
      /^(?:优先|先)借用?闲置(?:工位|座位)$/.test(text) ||
      /^(?:确|确认)?无闲置(?:才|再)(?:增设?|补)一套(?:同款|原款)桌椅$/.test(text) ||
      (!rule.hasDecisionText(text) &&
        /^保留(?:[一两二三四五六七八九十\d]+张)?(?:原桌|原有工位)(?:[、及和与](?:现有工具|工具|通路|通道|(?:[一两二三四五六七八九十\d]+版[\p{L}]{0,6})?原稿))+$/u.test(
          text
        ))
    ) {
      return true
    }
  }
  // The order and the layout have independent revisions.
  if (scope.asked?.length) {
    const checked = /^工单(?:修订)?第(\d+)版、(.+?)布置第(\d+)版已(?:分别)?核对$/.exec(text)
    const structural =
      /^(?:只有|仅)?(?:涉及|发生)底层(?:架构|结构)?(?:变更|改动|改变)(?:才|再)(?:报|请|交)老板(?:决定|拍板)$/
    if (
      scope.orderId &&
      (text === `已核对工单第${scope.revision}版、${scope.title}布置第${scope.layoutVersion}版` ||
        limit.test(text) ||
        (structural.test(text) && steps.some((t) => limit.test(t))) ||
        (!rule.hasDecisionText(text) &&
          /^不改动?(?:项目房[和及、])?[\p{Script=Han}]{0,6}原稿$/u.test(text)))
    ) {
      return true
    }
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
    /^(?:最后)?由(.{1,40}?)本人试用(?:后|并)?回传(?:结果)?$/.exec(text)
  return (
    (!!target && scope.beneficiary.includes(target[1])) ||
    (!!checked && Number(checked[1]) === scope.revision && checked[2] === scope.layoutVersion) ||
    (text.startsWith(scope.title) && count.test(text.slice(scope.title.length))) ||
    /^(?:无|没有)可借(?:空位|空席)$/.test(text) ||
    /^已在(?:原|本)群交给?设计部?(?:核对|检查)(?:现有|原有)?桌椅(?:[及与和]动作适配)?$/.test(
      text
    ) ||
    /^(?:待设计部?)?确认后依次交给?生产部?、工务部?办理$/.test(text) ||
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
  const info = [first, ...rest].map((s) => s.replace(/\s/g, ''))
  if (scope.orderId && info.some((s) => pending.test(s))) {
    const recorded = /^(?:工务?单第\d+版|原单|本单)已(?:批准施工|同意开工)(?:、工务已接手)?$/
    const missing = /^(?:尚未|未)登记(?:审批|批准)和接手(?:结果|回执)$/
    return (
      info.some((s) => recorded.test(s)) &&
      info.some((s) => missing.test(s)) &&
      info.every(
        (s) =>
          pending.test(s) ||
          missing.test(s) ||
          recorded.test(s) ||
          /^(?:仅有送审回执|未安装、未试用|保留原单等新情况|不重复派[单工])$/.test(s) ||
          (s.startsWith('卡在进入') && seatReference(s, scope) === true)
      )
    )
  }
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
