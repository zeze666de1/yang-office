export type Scope = {
  people: readonly string[]
  revision: number
  orderId?: string
  projectDirectory?: string
  beneficiary: readonly string[]
  kind: string
  layoutVersion?: string
  roomTitle?: string
  groupTitle?: string
  handoffs?: readonly string[]
  asked?: readonly string[]
  peerUpdate?: boolean
  roomId?: string
  title?: string
}

export function reason(line: string) {
  const fact = line.replace(/^(?:理由|依据|原因|说明)[：:]\s*/, '')
  if (
    /假设|假如|只要|如|倘|待|等|必须|需要|尚需|上次|转述|据说|可能|若|未确认|才|先确认/.test(fact)
  ) {
    return false
  }
  return /^(?:经核实|经核对|目前|现场|本次|本单|当前|已确认|由于|因)?(?:[\p{L}\d]{0,15}(?:缺(?:少)?(?:一|1|一个|1个)?(?:席|位|工位|座位)|已满员|已满座|无可借空位|没有空位|无空位|满员|满座|(?:席|位|工位|座位)(?:均|都|全部)?已(?:占用|坐满|占满)|工位不足|座位不足|确有需要|需求属实|通道畅通|不影响通行|符合要求|不涉及(?:底层|结构)改动)|(?:无|没有|不产生)新增(?:费用|成本|支出)|(?:费用|成本|预算|风险|影响)(?:为零|可控|已核实)|财务已确认)$/u.test(
    fact
  )
}

export const changesDecision =
  /[?？]|撤回|撤销|收回|否决|中止|等我|等候|等待|等.+确认|待.+(?:确认|批准)|再确认|暂|取消|另行|停|缓|条件|前提|如果|若|作废|失效|无效|不(?:是|准|要|同意|批|能|许|可|再|动|开工|施工|生效)|改口|更正|改为|先别|勿|禁止|不予|推迟|延后|驳回|方可|才可|才能|代签|改天|回头再|先不/

const disagreement =
  /批准|同意|授权|反对|复议|退回|另案|不做|拒绝|转述|并非|不属|其他员工|另[一张个单]|[未不]获|改由|改给|再议|重议|重新考虑|签字|前置|先等|才准|才允许|作罢|延迟|搁置|无关|代批/

export function hasDecisionText(words: string) {
  return changesDecision.test(words) || disagreement.test(words)
}

export function seatInstruction(line: string, scope: Scope) {
  const text = line.replace(/\s+/g, '')
  if (scope.handoffs?.length && scope.title && scope.layoutVersion) {
    const checked = `已核对工单第${scope.revision}版、${scope.title}布置第${scope.layoutVersion}版`
    const occupied = /^(.{1,40}?)和(.{1,40}?)各占一席$/.exec(text)
    const addition = /^批准仅为(.+?)增设一套现有款桌椅$/.exec(text)
    if (
      text === checked ||
      text === '无闲席可借' ||
      (occupied &&
        occupied[1] !== occupied[2] &&
        occupied
          .slice(1)
          .every((name) => scope.people.includes(name) && !scope.beneficiary.includes(name))) ||
      (addition && scope.beneficiary.includes(addition[1]))
    ) {
      return true
    }
  }
  if (
    scope.asked?.length &&
    (scope.asked.some(
      (name) =>
        text.startsWith(`已交${name}`) &&
        /^核对(?:原有|现有)?桌椅$/.test(text.slice(2 + name.length))
    ) ||
      /^(?:核对|确认|选型)后(?:接续|转交)(?:生产|工务|工程)(?:、(?:工务|工程))?$/.test(text))
  ) {
    return true
  }
  const single =
    /^(?:仅限|限|只限)(.{1,30}?)(?:一|1)(?:席|位|套)(?:的)?(?:可还原)?(?:工位|座位|桌椅|试装)?$/.exec(
      text
    )
  if (single) {
    return scope.beneficiary.includes(single[1])
  }
  // These are the two branches of the built-in vacancy check, not approval conditions.
  return (
    /^(?:现有|原有?|当前)?[一二两三四五六七八九十\d]*(?:席|位|工位|座位)(?:均|都|全部)?有人(?:使用|占用)$/.test(
      text
    ) ||
    /^保留(?:原有?)?[一二两三四五六七八九十\d]*(?:席|位|工位|座位)(?:及|与|和)(?:通道|走道)$/.test(
      text
    ) ||
    /^(?:现场)?(?:先|优先)(?:借用?|查|核对|使用)(?:可用|现有)?(?:闲座|空座|空位|闲位)$/.test(
      text
    ) ||
    /^(?:确认|核实)?(?:没有|无)(?:闲座|空座|空位|闲位)(?:再|才)(?:增设?|增加|新增|加)(?:一|1)(?:套|席)(?:桌椅|工位)?$/.test(
      text
    ) ||
    /^(?:原(?:有)?[一二两三四五六七八九十\d]*(?:席|位|工位|座位)|走道|通道)(?:不动|保留|不变|保持畅通)$/.test(
      text
    ) ||
    /^(?:恢复原布置|不(?:改动?|动)软件(?:(?:及|和|与)已有文件)?)$/.test(text)
  )
}

// Only reached for a verified peer answer. Status updates cannot create approval.
export function seatProgress(line: string, scope: Scope) {
  const words = line.replace(/\s+/g, '')
  if (
    scope.asked?.some(
      (name) =>
        words.startsWith(`已交${name}`) &&
        /^(?:核对适配(?:并制作(?:唯一的?)?(?:JSON)?(?:样件|清单))?|接手(?:安装|施工))$/.test(
          words.slice(name.length + 2)
        )
    )
  ) {
    return true
  }
  const progress = words.replace(/^\[([^\]]+)\]\([A-Za-z]:[\\/][^)]+\.json\)$/i, '$1')
  return (
    /^(?:交件|交付)后(?:由)?我(?:复核|核对)再转(?:工务|工程)$/.test(progress) ||
    /^(?:我)?已(?:逐项)?(?:复核|核对)(?:样件|清单|交件)$/.test(progress) ||
    /^(?:六|6)(?:项|字段)(?:与|和)(?:原单|本单|工单)(?:完全)?一致$/.test(progress) ||
    /^(?:最终)?(?:核对|复核)通过$/.test(progress) ||
    /^审批及(?:三|3)?部门交接完成$/.test(progress) ||
    scope.beneficiary.some((person) => {
      if (!person || !progress.includes(person)) {
        return false
      }
      const work = progress.replace(person, '本人')
      return (
        /^本人(?:工位|桌椅)(?:样件|清单|部件)?已(?:交付|交件)$/.test(work) ||
        /^(?:(?:现场安装|通道核验|通行检查|实装|试摆)[、及与和])+(?:本人){1,2}(?:试用|试坐)(?:反馈|记录)?待(?:完成|核实|复核)$/.test(
          work
        )
      )
    })
  )
}

// Instructions following a native handoff can span several paragraphs. Limit them to
// the corresponding worker's task and to factual progress. They cannot grant permission.
export function handoffStep(line: string, scope: Scope) {
  let words = line.trim()
  const named = /^[@＠]([^\s，,：:]+)[\s，,：:]+/.exec(words)
  if (named) {
    if (!scope.handoffs?.includes(named[1])) {
      return false
    }
    words = words.slice(named[0].length)
  }
  if (changesDecision.test(words) || disagreement.test(words)) {
    return false
  }
  if (/^\[[^\]]+\]\([a-z]:[\\/][^)]+\.json\)$/i.test(words)) {
    return true
  }
  const task = words.replace(/`[a-z]:[\\/][^`]+\.json`/i, '清单').replace(/\s+/g, '')
  // Only instructions after an independently recorded native handoff. Acceptance is separate.
  if (scope.kind === 'seat' && scope.handoffs?.length && scope.title) {
    const next = /^(?:在本群直接交给|再交)(.+?)(?:核件接手)?$/.exec(task)
    if (
      (named && task === '请接办本单') ||
      (scope.groupTitle && task === `核对${scope.groupTitle}项目现场的现有桌椅及人物动作`) ||
      (next && scope.people.includes(next[1])) ||
      task === `${scope.title}试用后回传结果` ||
      /^(?:确认选型后|各环节只交接一次|现场操作员负责可还原试摆|未经实际试用不登记采用)$/.test(
        task
      ) ||
      /^生产(?:部)?按原单规格(?:独立)?交付一份JSON(?:和本机绝对路径链接)?$/.test(task) ||
      /^工务(?:部)?完成后在(?:本|原)群点名(?:我|总经理)收件$/.test(task)
    ) {
      return true
    }
  }
  const delegated = task.replace(/^(?:已(?:交给?|请|安排|通知)|(?:选型|交件|交付)后请)/, '')
  if (delegated !== task) {
    const assignee = scope.people.find((person) => delegated.startsWith(person))
    return (
      !!assignee &&
      /^(?:按(?:选型|原单|图))?(?:接手|负责)?(?:制作|生产|安装|核对|布置|交付)(?:工位|桌椅|清单|部件)?$/.test(
        delegated.slice(assignee.length)
      )
    )
  }
  const recipient =
    /^(?:随后|再|接着|并)?(?:(?:在|于)(?:原|本)(?:话题|群))?(?:(?:贴|发|附)上?(?:原件|文件)?链接)?(?:交给|交由|转给|转交)(.+)$/.exec(
      task
    )
  if (recipient) {
    return scope.people.includes(recipient[1])
  }
  const trial =
    /^(?:实际|现场)?(?:安装|装入|到位|实装)后(?:由|请)(.+?)(?:本人)?(?:试坐|试用|复试)(?:并?(?:反馈|回报)(?:结果)?)?$/.exec(
      task
    )
  if (trial) {
    return scope.beneficiary.includes(trial[1])
  }
  if (named && /试坐|试用|通行/.test(task) && !scope.beneficiary.includes(named[1])) {
    return false
  }
  return (
    /^请?先?(?:核对|确认|检查)(?:(?:现有|原有|人物)?(?:闲座|座位|工位|桌椅|通道|走道|型号|动作|适配)[、及与和]?)+$/.test(
      task
    ) ||
    /^(?:请)?按(?:原单|工单|本单)(?:要求)?(?:本人|亲自)?(?:回复|回报|确认)$/.test(task) ||
    /^(?:生产|设计)(?:部)?(?:核对|核实|确认)(?:适配|型号|尺寸)后(?:独立|独自)?(?:执笔|写入|交件|制作)$/.test(
      task
    ) ||
    /^按(?:原单|工单|本单)(?:六|6)个?字段(?:生成|写入|交付)(?:唯一|一份)?(?:文件)?清单$/.test(
      task
    ) ||
    /^(?:工务|工程)部?接手后(?:回点|通知|交给)(?:我|总经理)(?:核件|核对|复核)$/.test(task) ||
    /^(?:设计部?)?(?:沿用|选用|采用)(?:现有|原有|标准)桌椅$/.test(task) ||
    /^(?:试装|工位|桌椅)?(?:文件|交件|配件|部件|清单)(?:核验|复核|核对)通过$/.test(task) ||
    /^(?:工务|工程)部?已接手(?:安装|施工)?$/.test(task) ||
    /^(?:生产部?)?(?:交件|清单|文件)(?:的)?(?:六|6)个?字段(?:与|和)(?:原单|本单|工单)(?:完全)?一致$/.test(
      task
    ) ||
    /^(?:项目|工作)目录(?:仅|只)?新增(?:这|该)?一份(?:文件|清单)$/.test(task) ||
    /^(?:原[一二两三四五六七八九十\d]*(?:席|位|座位|工位)|走道|通道|恢复原布置|的操作|的步骤|、|及|与|和)+(?:均|都)?待(?:现场|实装)(?:复核|验证|核对)$/.test(
      task
    ) ||
    /^(?:请)?(?:在)?(?:实际|现场)?(?:装入|实装|安装)后(?:亲自|本人)?(?:试坐|试用|入座|起身|通行|走动|、|及|与|和)+$/.test(
      task
    ) ||
    /^(?:并|请)?(?:在)?(?:本|原)?(?:群|话题)?(?:反馈|回报)(?:使用|试用|试坐)?结果$/.test(task)
  )
}

export function clearInstruction(line: string, scope?: Scope) {
  const text = line.replace(/^(?:[-·]|\d+[、.])\s*/, '').replace(/\s+/g, '')
  if (scope?.kind === 'seat' && seatInstruction(text, scope)) {
    return true
  }
  if (
    /^(?:禁止|不得|请勿|不要|不)(?:改动|影响|挪动|移动)(?:原有|现有|其他|原)?(?:楼层|工位|座位|桌椅|同事|通道|台灯)$/.test(
      text
    )
  ) {
    return true
  }
  if (
    scope?.kind === 'tool' &&
    /^(?:请)?(?:验证|检查|核对|测试|复测)(?:停用(?:后|时)?(?:可)?回退|换图不重跑)(?:(?:与|和|及|、)换图不重跑)?$/.test(
      text
    )
  ) {
    return true
  }
  if (
    changesDecision.test(text) ||
    /但|再议|待|等|未|签字后|通过后|撤|转述|不得|不做|不装|限于|仅限|前置|再开工|再施工|拒绝|代批/.test(
      text
    )
  ) {
    return false
  }
  const step = text.replace(/^(?:理由|依据|原因|说明|分工|安排|执行|施工安排)[：:]/, '')
  if (
    reason(step) ||
    /^(?:保留|不动|保持)(?:原人原席|原人原位|原有座位|原有工位|原座位|原工位)(?:不变)?$/.test(step)
  ) {
    return true
  }
  const target =
    /^(?:仅|只)?(?:为|给)(.{1,40}?)(?:增设|新增|补充|补|增加)(?:一|1)(?:套|张|个|席)?(?:可还原)?(?:工位|座位|桌椅)$/.exec(
      step
    )
  if (target) {
    return !scope || scope.beneficiary.includes(target[1])
  }
  const named =
    /^[@＠](.{1,24}?)请(?:先|立即)?(?:核对|确认|选用|设计|按图|交付|制作|办理|接手|安排|复验|验收|检查|生产|核实|在原话题|出图)(?:现有|原有|指定)?(?:桌椅|工位|清单|型号|尺寸|安装|部件|设计|方案|动作|适配|交件|通道|和|与|及|、)*$/.exec(
      step
    )
  if (named) {
    return !scope || scope.people.includes(named[1])
  }
  if (
    /^(?:核对|确认|选型|核实|检查)(?:无误)?后(?:请)?(?:在|于)?(?:本|原)?(?:群|话题)?(?:回复|说明|回报)[“「"]?(?:选用|采用|确认|沿用)(?:现有|原有|标准)桌椅[”」"]?$/.test(
      step
    ) ||
    /^(?:再|并)?交(?:给|由)?[\p{L}]{1,20}(?:总监|负责人|部)按(?:本单|工单)(?:第\d+版)?(?:JSON|清单|原文|独立|内容)*(?:写入|制作|产出|交付)(?:\x60?[A-Za-z]:[\\/][^\x60]+\.json\x60?)?$/u.test(
      step
    ) ||
    /^(?:贴|发|附|给出)(?:上)?(?:Markdown)?(?:本机)?(?:绝对路径|原件|文件)?链接(?:交|请|由)?(?:[\p{L}]{1,20}(?:总监|负责人|部)(?:接手)?(?:安装|交件|核对|复核|复试))?$/u.test(
      step
    ) ||
    /^(?:由|请)?[\p{L}]{0,12}(?:试用|验证|核对|测试|复试|验收|复测)(?:并(?:反馈|回报|记录))?(?:走动|通道|入座|落座|工位|布置|本单|还原|操作|按钮|功能|流程|结果|是否可用|是否有效|与|及|和|、)+$/u.test(
      step
    )
  ) {
    return true
  }
  const task = step.replace(
    /^(?:请通知|请|由|通知|交给|交由|安排)?(?:[@＠]?[\p{L}]{1,12}?(?:总监|负责人)|设计部?|生产部?|工务部?|工程部?|质审部?|质检部?|使用部门|设计同事|生产同事|工务同事|工程同事)?[：:]?/u,
    ''
  )
  if (
    scope?.kind === 'tool' &&
    /^(?:请|负责)?(?:在(?:原|本)话题)?(?:确认)?(?:接手|安排|核对|完成|接入|绑定)?(?:本单|本次|本版)?(?:工位|桌面)?(?:原工具|工具|快捷项)?(?:接线|接入|绑定|连接)$/.test(
      task
    )
  ) {
    return true
  }
  if (
    scope?.kind === 'software' &&
    /^(?:请|负责)?(?:先|按原路径)?(?:复现|修复|复测|验证)(?:本单|问题|故障|原问题|原故障)?$/.test(
      task
    )
  ) {
    return true
  }
  return /^(?:请|负责)?(?:今天|立即|现在|照常)?(?:按(?:本单|图|原方案|方案|计划|此方案|原计划|本方案|图纸))?(?:执行|施工|安装|布置|开工|动工|加座|安排工位|接手|核图|出图|设计|选型|制作|备料|生产|打样|交件|交付|复核|复试|验收|试用|落位|核对|确认)(?:现有|原有|这套|一套)?(?:桌椅|工位|清单|部件|图纸|图样|通道|尺寸|位置|方案|型号|桌椅型号|工位安装)?$/.test(
    task
  )
}
