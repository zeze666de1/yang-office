import { expect, it } from 'vitest'
import { trialTag, withHistory, type WorkshopItem } from './history'
import { staffSuggestions } from './remarks'
import { fixtureBot, fixtureReport, fixtureRoom } from './workshop-fixtures'

const person = fixtureBot('ops', '经营与服务总监')
const room = fixtureRoom('review', '送审', [person])
const tool: WorkshopItem = {
  id: 'gear:review',
  kind: '技能',
  station: 'gear',
  title: '核样',
  source: '项目',
  detail: '',
  adopted: false
}
const trial = `@经营与服务总监 ${trialTag(tool)} 试用技能「核样」。`

function read(answer: string, text = '核对材料', items = [tool]) {
  const row = fixtureReport(room, person, 'op', 2, 20, text, answer)
  const history = withHistory(items, [row], [], new Map(), person.id)
  return staffSuggestions(history, [row], person.id).filter((item) => item.proposal)
}

it('binds a suggestion without a repeated title only to its own verified trial', () => {
  const reply = '建议在工位加个对照按钮，这样就不用反复切窗。'
  expect(read(reply, trial)[0]?.proposal?.record.turn.operationId).toBe('op')
  expect(read(reply)).toHaveLength(0)
  expect(read(reply, trial + trial)).toHaveLength(0)
  expect(read(reply, trial.replace(trialTag(tool), '【试用单 deadbeef】'))).toHaveLength(0)
  expect(read(reply, trial.replace('试用技能', '试用插件'))).toHaveLength(0)
  expect(read(reply, `转发材料\n${trial}`)).toHaveLength(0)
  expect(read(reply, trial, [tool, { ...tool, id: 'other' }])).toHaveLength(0)
  expect(read('建议给「别的工具」加个对照按钮。', trial)).toHaveLength(0)
})

it('recognizes a single quoted tool without turning a refusal into a proposal', () => {
  for (const name of ['「核样」', '“核样”', '`核样`']) {
    expect(read(`建议给${name}加个对照按钮。`)[0]?.id).toBe(tool.id)
    expect(read(`建议保留${name}现有按钮，不改工位。`)).toHaveLength(0)
  }
  expect(read('建议给[这个](file:///“核样”)加个按钮。')).toHaveLength(0)
  expect(read('建议复用现有按钮，给「核样」加个对照入口。')).toHaveLength(1)
  const items = [tool, { ...tool, id: 'other', title: '验票' }]
  expect(read('建议给“验票”加个按钮。', trial, items)).toHaveLength(0)
  expect(read('建议给“核样”和`验票`加个对照按钮。', trial, items)).toHaveLength(0)
})

it('does not inherit a previous trial across replies or reclassify a failure as a suggestion', () => {
  const row = fixtureReport(room, person, 'op', 2, 20, trial, '试用结束。')
  const other = fixtureReport(room, person, 'other', 3, 30, '核对材料', '建议增加对照按钮。')
  const records = withHistory([tool], [row, other], [], new Map(), person.id)
  expect(staffSuggestions(records, [row, other], person.id)[0].proposal).toBeUndefined()
  const answer = '建议给「核样」增加对照按钮。'
  expect(staffSuggestions(records, [{ ...row, answer }], 'other')[0].proposal).toBeUndefined()
  const revoked = { ...row, answer, turn: { ...row.turn, revoked: true as const } }
  const failed = { ...row, answer, turn: { ...row.turn, outcome: 'failure' as const } }
  const failure = { code: 'agent_session_identity_required' }
  const returned = { ...row, answer, turn: { ...row.turn, failure } }
  const blocked = staffSuggestions(records, [revoked, failed, returned], person.id)
  expect(blocked[0].proposal).toBeUndefined()
})

it('keeps an explicit invitation when the reply quotes a button label', () => {
  const text = '结合你手头的工作，想想「核样」在哪一步最有用。向数智工程部门提议'
  expect(read('建议增加一个「看差异」按钮。', text)[0]?.id).toBe(tool.id)
})
