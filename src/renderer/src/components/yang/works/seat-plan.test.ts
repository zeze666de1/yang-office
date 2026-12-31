import { describe, expect, it } from 'vitest'
import { managerDecision, crewInstruction } from './decision'
import type { Scope } from './seat-plan'

const scope: Scope = {
  kind: 'seat',
  revision: 3,
  layoutVersion: '0',
  roomId: 'dept/library',
  people: ['小松', '小叶', '设计主管', '生产主管'],
  beneficiary: ['小叶'],
  handoffs: ['设计主管']
}

describe('an ordinary seat with a delegated vacancy check', () => {
  const plan: Scope = {
    ...scope,
    orderId: 'desk-9',
    title: '内勤室',
    survey: { designer: '设计主管', request: '文书部内勤室需要小叶核对例会清单。' }
  }
  const text = [
    '同意开工，仅限文书部内勤室小叶的固定工位。工务单 `desk-9`，已核实工单修订第3版、房间布置第0版。',
    '小松使用2号椅，小叶尚未分配固定工位。优先借用闲置工位，核实无空位后，才可补一套同款桌椅。',
    '@设计主管 请接手设计，核对内勤室现有桌椅和入座动作。1. 生产主管核对适配，再交工务。',
    '如涉及底层结构变更，暂停该部分并报影响和回退办法。目前状态为已批准，待设计确认。'
  ].join('\n')
  const read = (s: string, context = plan) => managerDecision(s, undefined, context)
  it('keeps the inventory choice inside the current approval', () => {
    expect(read(text)).toBe('approve')
    expect(read(text, { ...plan, survey: undefined })).toBe('review')
    expect(read(text, { ...plan, handoffs: [] })).toBe('review')
    for (const [from, to] of [
      ['同意开工', '转述同意开工'],
      ['同意开工', '同意开工？'],
      ['小叶', '小松'],
      ['内勤室', '档案室'],
      ['desk-9', 'desk-8'],
      ['第3版', '第0版'],
      ['布置第0', '布置第1'],
      ['无空位', '无空位且老板批准'],
      ['一套', '两套'],
      ['该部分', '本单'],
      ['核对适配', '核对适配后等财务确认']
    ]) {
      expect(read(text.replace(from, to))).not.toBe('approve')
    }
    for (const more of [
      '暂缓。',
      '待老板确认后批准。',
      '需另行复核。',
      '改为只借不增。',
      '退回重做。'
    ]) {
      expect(read(text + more)).not.toBe('approve')
    }
    expect(read(`${text}撤销批准。`)).toBe('decline')
  })
  it('accepts equivalent scope and stock wording only on the same delegated order', () => {
    const compact = text.replace(
      '优先借用闲置工位，核实无空位后，才可补一套同款桌椅。',
      '先借闲置座位，没有才增一套。'
    )
    const colon = (s: string) => s.replace('开工，', '开工：')
    const short = (s: string) => s.replace('小叶的固定工位', '小叶固定工位')
    for (const reply of [colon(text), short(text), compact, short(colon(compact))]) {
      expect(read(reply)).toBe('approve')
      expect(read(reply, { ...plan, survey: undefined })).toBe('review')
      expect(read(reply.replace('小叶', '小松'))).not.toBe('approve')
      expect(read(reply.replace('一套', '两套'))).not.toBe('approve')
      expect(read(`${reply}暂缓施工。`)).not.toBe('approve')
      expect(read(`${reply}撤销批准。`)).toBe('decline')
    }
  })
  it('distinguishes installation status from accepting the job', () => {
    const crew = (s: string, role = 'engineering') =>
      crewInstruction(s, role, plan.people, false, plan)
    const choice = '采用现有桌椅。不动项目房及练习原稿。'
    const reply = '我已接手桌椅安装。尚未登记施工批准状态，小叶尚未绑定内勤室固定工位。'
    expect(crew(choice, 'design')).toBe(true)
    expect(crew(`${choice}改为新款。`, 'design')).toBe(false)
    expect(crew(reply)).toBe(true)
    expect(crew(reply.replace('小叶', '小松'))).toBe(false)
    expect(crew(reply.replace('已接手', '尚未接手'))).toBe(false)
    for (const more of ['尚未获批。', '只是转述。', '暂缓。', '老板批准后再接手。', '退件。']) {
      expect(crew(reply + more)).toBe(false)
    }
  })
})
