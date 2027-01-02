import { describe, expect, it } from 'vitest'
import { crewInstruction, managerDecision, progressOnly } from './decision'
import type { Scope } from './instructions'

const scope: Scope = {
  kind: 'seat',
  revision: 3,
  layoutVersion: '0',
  roomId: 'dept/design',
  title: '设计部',
  groupTitle: '布置组',
  people: ['小叶', '小松', '小林', '设计主管', '生产主管'],
  beneficiary: ['小叶'],
  handoffs: ['设计主管']
}
const approval = [
  '批准施工。已核对工单第 3 版、设计部布置第 0 版，小松和小林各占一席，无闲席可借，批准仅为小叶增设一套现有款桌椅。',
  '@设计主管 请接办本单，核对布置组项目现场的现有桌椅及人物动作，确认选型后，在本群直接交给生产主管。',
  '现场操作员负责可撤回试摆，设计部试用后回传结果，未经实际试用不登记采用。'
].join('\n')
const decide = (answer: string) => managerDecision(answer, undefined, scope)

const meeting: Scope = {
  kind: 'seat',
  revision: 1,
  layoutVersion: '0',
  title: '会务执行',
  people: ['总经理', '夏宁', '品牌与空间总监', '生产技术总监', '工务总监'],
  beneficiary: ['夏宁'],
  handoffs: []
}
const original = [
  '**批准施工。**',
  '已独立核实工单修订第 1 版、房间布置第 0 版，会务执行六人五席，原五席均有人使用，没有可借空位。',
  '批准为夏宁增设一套可撤回的桌椅，保留原五席和通道，若影响通行或原有工位，仅撤回新增桌椅。',
  '已在原群交设计核对现有桌椅，待设计确认后依次交生产、工务办理，最后由夏宁本人试用回传。',
  '本次仅限本机虚构室内布置，不改系统、不采购、不外发、不代验。'
].join('\n\n')
const review = (answer: string, context = meeting) =>
  managerDecision(answer, '会务执行 · 夏宁的工位', context)
const productionUpdate =
  '原单已正确记录施工批准，生产交件已核实并交工务总监接手，现场安装及夏宁本人试用尚待确认。'
const worksUpdate = [
  '**夏宁工位已批准施工，当前卡在工务间的原群回执核对环节。**',
  '[夏宁工位.json](F:/team/夏宁工位.json)',
  '生产交件与原生留版已核对一致，但工务间仍将设计、生产记为待核，尚未登记工务接手回执，因此暂未进入现场安装。',
  '原五席、通道及夏宁本人试用均未验收，按要求保留原单，待有新情况再核，不重复派工。'
].join('\n\n')
const peer = { ...meeting, peerUpdate: true }

describe('same-order manager follow-ups', () => {
  it('separates a decision with a handoff from a later report citing an earlier approval', () => {
    const productionLink = 'F:/orders/小叶工位.json'
    const read = {
      ...scope,
      orderId: 'seat',
      peerUpdate: true,
      productionLink,
      approvalPosts: new Set([8, 10])
    }
    const handoff = '已按核对一致的生产交件交工务接手安装。'
    const grant = `批准施工，${handoff}`
    const report = [
      '**小叶工位原单仍显示待核，卡在经理审批状态。**',
      '第 8 帖已记录批准施工，但后续经理回执又显示待核。设计、生产和工务回执均已到位。',
      `[小叶工位.json｜生产交件原件](${productionLink})`,
      '已核对六个字段及关联留版，内容一致。目前未见安装完成记录。',
      '原三席、工具和通路仍待现场复核，小叶本人尚未试用，不代报验收通过。'
    ].join('\n')
    expect(review(grant, read)).toBe('approve')
    expect(review('同意开工。已将核验通过的生产清单转交工务负责施工。', read)).toBe('approve')
    expect(review(handoff, read)).toBe('review')
    expect(progressOnly(handoff, read)).toBe(true)
    expect(progressOnly('原单仍显示待核，小叶本人未试坐。', read)).toBe(true)
    expect(review(report, read)).toBe('review')
    expect(progressOnly(report, read)).toBe(true)
    expect(progressOnly(report, { ...read, peerUpdate: false })).toBe(false)
    expect(progressOnly(report, { ...read, approvalPosts: new Set([10]) })).toBe(false)
    expect(progressOnly(report.replace(productionLink, 'F:/other/小叶工位.json'), read)).toBe(false)
    expect(progressOnly(report.replace('小叶本人', '小松本人'), read)).toBe(false)
    for (const base of [grant, report]) {
      for (const change of [
        '撤回批准。',
        '不批准施工。',
        '暂停安装。',
        '等老板确认。',
        '改为第4版。'
      ]) {
        expect(review(base + change, read)).not.toBe('approve')
        expect(progressOnly(base + change, read)).toBe(false)
      }
    }
  })

  it('recognizes both peer reports without granting a new approval or erasing the old one', () => {
    for (const message of [productionUpdate, worksUpdate]) {
      expect(review(message, peer)).toBe('review')
      expect(progressOnly(message, peer)).toBe(true)
      expect(progressOnly(message, meeting)).toBe(false)
      expect(progressOnly(message, { ...peer, kind: 'software' })).toBe(false)
      expect(progressOnly(message, { ...peer, beneficiary: ['小松'] })).toBe(false)
    }
    expect(review('批准施工。', peer)).toBe('approve')
    expect(progressOnly('批准施工。', peer)).toBe(false)
    expect(progressOnly(original, peer)).toBe(false)
    const update =
      '本单已记录施工批准。生产交件已核实并交给工务接手。现场安装与小叶本人试用待确认。'
    expect(progressOnly(update, { ...scope, peerUpdate: true })).toBe(true)
    expect(progressOnly('夏宁工位已批准施工。现场安装及夏宁本人试用尚待确认。', peer)).toBe(false)
  })

  it('keeps a later refusal, revocation or hold effective even after a progress report', () => {
    for (const message of [productionUpdate, worksUpdate]) {
      for (const change of ['不批准施工。', '撤回批准。', '撤销原批准。']) {
        expect(review(message + change, peer)).toBe('decline')
        expect(progressOnly(message + change, peer)).toBe(false)
      }
      const pending = ['暂缓施工。', '改为待核。', '待本人确认后方可施工。', '另报第 2 版。']
      for (const change of pending) {
        expect(review(message + change, peer)).not.toBe('approve')
        expect(progressOnly(message + change, peer)).toBe(false)
      }
    }
    const hold = worksUpdate.replace('暂未进入现场安装', '暂缓现场安装')
    expect(progressOnly(hold, peer)).toBe(false)
    expect(progressOnly(worksUpdate.replace('保留原单', '取消原单'), peer)).toBe(false)
    expect(progressOnly(worksUpdate.replace('夏宁工位.json', '小松工位.json'), peer)).toBe(false)
    expect(progressOnly(worksUpdate.replace('不重复派工', '暂不批准安装'), peer)).toBe(false)
    expect(progressOnly(productionUpdate.replace('现场安装', '施工审批'), peer)).toBe(false)
    expect(progressOnly(productionUpdate.replace('记录施工批准', '撤回施工批准'), peer)).toBe(false)
  })
})

describe('seat decision and subsequent work', () => {
  it('keeps a current decision separate from a conditional removal of new furniture', () => {
    const fallback = '若影响通行或原有工位，仅撤回新增桌椅。'
    expect(review(original)).toBe('approve')
    expect(review(original, { ...meeting, handoffs: ['品牌与空间总监'] })).toBe('approve')
    expect(review(original.replace(fallback, ''))).toBe('approve')
    expect(review(`批准施工。${fallback}`)).toBe('approve')
    expect(decide('同意开工。如果安装后挡路，只移除本次新增的一套桌椅。')).toBe('approve')
    expect(review(fallback)).toBe('review')
    expect(review(original.replace('**批准施工。**', ''))).toBe('review')
  })

  it('does not extend a decision to other people, locations, revisions or kinds of work', () => {
    for (const [from, to] of [
      ['为夏宁', '为林澄'],
      ['由夏宁', '由林澄'],
      ['会务执行', '行政事务'],
      ['修订第 1', '修订第 2'],
      ['布置第 0', '布置第 1'],
      ['新增桌椅', '原有桌椅'],
      ['仅撤回新增桌椅', '仅撤回新增桌椅并移走原工位']
    ]) {
      expect(review(original.replace(from, to))).not.toBe('approve')
    }
    expect(review(original, { ...meeting, kind: 'software' })).not.toBe('approve')
    expect(review(original, { ...meeting, beneficiary: ['小松'] })).not.toBe('approve')
  })

  it('preserves revocations, deferrals, prerequisites and attributed speech', () => {
    for (const change of ['暂不批准。', '撤回批准。', '撤销施工批准。', '停止施工。']) {
      expect(review(original + change)).toBe('decline')
    }
    for (const answer of [
      '批准施工。如有问题须另报批准后施工。',
      '批准施工。待设计确认后再批准施工。',
      '待设计确认后，批准施工。',
      '转述设计意见：批准施工。',
      '“批准施工。”是此前意见。',
      `${original}延期办理。`,
      `${original}改为待核。`,
      `${original}请老板决定。`,
      original.replace('仅撤回新增桌椅', '撤回本次施工批准')
    ]) {
      expect(review(answer)).not.toBe('approve')
    }
    expect(review('请老板决定。')).toBe('escalate')
  })

  it('keeps reversible furniture distinct from a withdrawn design selection', () => {
    const selected = (text: string) =>
      crewInstruction(text, 'design', meeting.people, false, meeting)
    const answer =
      '选用现有桌椅。夏宁工位仅增一套可撤回的橡木书桌（desk）和蓝色转椅（chair），与会务执行原五席同款。' +
      '本机已核对两件图像和人物动作配置，支持到位落座、离席转为行走。' +
      '现场未验证新席摆位、原五席与通道是否不受影响，也未验证夏宁本人入座、起身和通行。'
    expect(selected(answer)).toBe(true)
    expect(selected(answer.replace('夏宁工位', '小松工位'))).toBe(false)
    expect(selected(`${answer}撤回选型。`)).toBe(false)
    expect(selected(`${answer}改为其他型号。`)).toBe(false)
    expect(selected(answer.replace('选用现有桌椅。', ''))).toBe(false)
  })
})

describe('seat approval and reversible trial', () => {
  it('does not treat a reversible trial as a revoked approval', () => {
    expect(decide(approval)).toBe('approve')
    expect(decide(`${approval}撤回批准。`)).toBe('decline')
    expect(decide(`${approval}暂停施工。`)).not.toBe('approve')
    expect(decide(`${approval}先等财务确认。`)).not.toBe('approve')
    expect(decide(approval.replace('批准施工。', ''))).not.toBe('approve')
  })
  it('requires a matching beneficiary, group, handoff and both versions', () => {
    for (const [from, to] of [
      ['小叶', '小松'],
      ['设计部布置', '生产部布置'],
      ['布置组', '其他组'],
      ['工单第 3', '工单第 0'],
      ['布置第 0', '布置第 3'],
      ['@设计主管', '@生产主管']
    ]) {
      expect(decide(approval.replace(from, to))).not.toBe('approve')
    }
    expect(managerDecision(approval, undefined, { ...scope, handoffs: [] })).not.toBe('approve')
  })
  it('checks the layout version separately for ordinary seat selection', () => {
    const selected = (text: string) => crewInstruction(text, 'design', scope.people, false, scope)
    const reply = '选用现有桌椅。已核对工单第 3 版、房间布置第 0 版。'
    expect(selected(reply)).toBe(true)
    expect(selected(reply.replace('第 0', '第 3'))).toBe(false)
    expect(selected(`${reply}撤回选型。`)).toBe(false)
  })
  it('distinguishes an unregistered trial from a pending or withdrawn handoff', () => {
    const accepted = (text: string) =>
      crewInstruction(text, 'engineering', scope.people, false, scope)
    const reply = '工务已接手工位安装。当前待现场操作员可撤回试摆，尚未登记采用。'
    expect(accepted(reply)).toBe(true)
    expect(accepted(`${reply}撤回接手。`)).toBe(false)
    expect(accepted(`${reply}尚未核对部件。`)).toBe(false)
    expect(accepted(reply.replace('已接手', '尚未接手'))).toBe(false)
  })
})

describe('seat work with a separate room baseline', () => {
  const context = { ...scope, orderId: 'desk-7', projectDirectory: 'D:/project' }
  const decide = (text: string) => managerDecision(text, undefined, context)
  const select = (text: string) => crewInstruction(text, 'design', scope.people, false, context)
  const install = (text: string) =>
    crewInstruction(text, 'engineering', scope.people, false, context)
  const plan = [
    '**已批准施工。**',
    '已核对工单 `desk-7` 第3版，设计部 `dept/design` 布置第0版。',
    '小松、小林原座均已占用，小叶尚未分配本部门工位。先借用闲置座位，确认无闲置再补一套同款桌椅。',
    '保留两张原桌、工具及通道。@设计主管 请核对空位和桌椅款式，并说明补位方案。',
    '选型确认后安排生产制作、工务安装及小叶本人试用。核验从工位返回本群查看第8帖留版。',
    '`D:/project`'
  ].join('\n')
  it('binds inventory, the named handoff and the trial to this request', () => {
    expect(decide(plan)).toBe('approve')
    for (const [from, to] of [
      ['desk-7', 'desk-9'],
      ['第3版', '第0版'],
      ['第0版', '第3版'],
      ['dept/design', 'dept/other'],
      ['小叶本人', '小林本人'],
      ['小松、小林', '小叶、小林'],
      ['@设计主管', '@生产主管'],
      ['D:/project', 'D:/other'],
      ['已批准施工。', '批准施工？'],
      ['已批准施工。', '转述：批准施工。']
    ]) {
      expect(decide(plan.replace(from, to))).not.toBe('approve')
    }
    expect(decide(`${plan}撤销批准。`)).toBe('decline')
    expect(decide(`${plan}改为先等老板同意。`)).toBe('review')
    expect(decide('请老板决定。')).toBe('escalate')
    expect(decide('需老板同意。')).toBe('escalate')
  })
  it('distinguishes a stock fallback and an outstanding trial from conditional commitments', () => {
    const selection =
      '采用标准桌椅。依据总经理核对的设计部第0版布置，若无闲置工位，补一套同款桌椅。'
    const receipt =
      '工务接手桌椅安装。设计部布置基准为第0版。待现场确认安装结果和小叶本人试用，尚未验收。'
    expect(select(selection)).toBe(true)
    expect(select(`${selection}小松尚无本部门工位。`)).toBe(false)
    expect(install(receipt)).toBe(true)
    expect(install('我已接手工位安装。待现场核验安装效果。')).toBe(true)
    expect(select(selection.replace('若无闲置工位', '若收到批准'))).toBe(false)
    expect(select(selection.replace('第0版', '第3版'))).toBe(false)
    expect(install(receipt.replace('设计部', '别处'))).toBe(false)
    expect(install(receipt.replace('小叶', '小林'))).toBe(false)
    expect(install(receipt.replace('安装结果', '接手资格'))).toBe(false)
    for (const change of ['需老板同意。', '暂缓施工。', '撤回。', '只是转述。', '是否执行？']) {
      expect(select(selection + change)).toBe(false)
      expect(install(receipt + change)).toBe(false)
    }
  })
})

describe('seat decisions and peer reports in a different room', () => {
  const work = {
    ...scope,
    orderId: 'bench',
    title: '会客室',
    roomId: 'dept/lounge',
    revision: 5,
    layoutVersion: '2',
    people: ['明月', '许姐', '苏河'],
    beneficiary: ['明月'],
    handoffs: [],
    asked: ['苏河']
  }
  it('keeps a separate scope exclusion distinct from pending permission', () => {
    const answer = '同意开工。只做室内试摆。明月尚无固定工位，只有发生底层改变才请老板拍板。'
    const read = (text: string) => managerDecision(text, undefined, work)
    expect(read(answer)).toBe('approve')
    expect(read(answer.replace('只做室内试摆。', ''))).toBe('review')
    expect(read(`${answer}本次也需老板同意。`)).toBe('review')
    expect(read(`${answer}撤销批准。`)).toBe('decline')
  })
  it('requires current mail, trial target and card evidence for progress', () => {
    const follow = { ...work, peerUpdate: true }
    const tasks = '交件核验后转交工务施工，已委托苏河在项目目录生成《明月工位.json》并复核适配。'
    const card = '卡片依然显示待复核，未登记批准和接手结果，工单第5版已同意开工。'
    expect(progressOnly(tasks, follow)).toBe(true)
    expect(progressOnly(tasks.replace('明月', '许姐'), follow)).toBe(false)
    expect(progressOnly(tasks, { ...follow, asked: ['许姐'] })).toBe(false)
    expect(progressOnly(card, follow)).toBe(true)
    expect(progressOnly(card, work)).toBe(false)
    expect(progressOnly(card.replace('第5版', '第4版'), follow)).toBe(false)
    expect(progressOnly(`${card}暂停办理。`, follow)).toBe(false)
  })
  it('distinguishes accepting a job from on-site access', () => {
    const accept = (s: string) => crewInstruction(s, 'engineering', work.people, false, work)
    const reply = '我已接手桌椅施工。暂时不能现场试用。会话缺少页面。'
    expect(accept(reply)).toBe(true)
    for (const change of ['退件。', '复核后再施工。', '仅为转述。', '尚未接手。', '先暂停。']) {
      expect(accept(reply + change)).toBe(false)
    }
  })
})
