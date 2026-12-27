import { expect, it } from 'vitest'
import { leisureRun, type LeisureOffer } from '../../shared/yang-engines/leisure'
import { chooseEmployee, leisureResult, readDecision } from './decision'

const offer: LeisureOffer = {
  botId: 'sample',
  agent: 'codex',
  mood: '放松',
  interests: [],
  choices: [{ id: 'ink', kind: 'wear', label: '墨蓝' }]
}
const run = leisureRun.parse({
  id: '794c6569-7375-4000-8000-000000000001',
  botId: offer.botId,
  agent: offer.agent,
  at: 1,
  status: 'preparing'
})
const finish = (end: Parameters<typeof leisureResult>[2], sent = true) =>
  leisureRun.parse(leisureResult(run, offer, end, sent, () => true))

it('only marks a confirmed timeout, preserving delivery and unknown outcomes', () => {
  expect(finish('timed_out', false).status).toBe('withheld')
  const late = finish('timed_out')
  expect(late.status).toBe('unknown')
  expect(late.reason).toContain('超时')
  expect(finish(undefined, false).status).toBe('withheld')
  for (const result of [
    finish(undefined),
    finish({ unavailable: 'unread' }),
    finish({ unavailable: 'removed' }),
    finish({ unavailable: 'shared' }),
    finish({ unavailable: 'edited' }),
    finish({ unavailable: 'unattributed' })
  ]) {
    expect(result.status).toBe('unknown')
    expect(result.reason).toBeTruthy()
    expect(result.reason).not.toContain('超时')
    expect(result.choice).toBeUndefined()
  }
})

it('only a successful, valid choice may count as rest even if a stopped turn has prose', () => {
  const message = JSON.stringify({ choice: '休息', reason: '想歇一会儿' })
  expect(finish({ outcome: 'failure', message, refused: true }).status).toBe('withheld')
  expect(finish({ outcome: 'failure', message, interrupted: true }).status).toBe('failed')
  expect(finish({ outcome: 'cancellation', message }).status).toBe('failed')
  expect(finish({ outcome: 'success', message: '' }).status).toBe('failed')
  expect(finish({ outcome: 'success', message })).toMatchObject({
    status: 'rest',
    reason: '想歇一会儿'
  })
  const wear = JSON.stringify({ choice: '墨蓝', reason: '想换个颜色' })
  expect(finish({ outcome: 'success', message: wear }).status).toBe('pending')
})

const now = new Date(2026, 5, 10, 12).getTime()
const yesterday = new Date(2026, 5, 9, 12).getTime()
const department = { people: 6, paired: 5, free: 0, busy: 0, idle: 6, unassigned: 1, requested: 0 }
const seat = {
  kind: 'seat' as const,
  id: 'seat/dept/events/peer/0',
  peerId: 'peer',
  label: '为本部门缺座的同事申请工位'
}
const lead: LeisureOffer = {
  ...offer,
  botId: 'lead',
  department,
  choices: [...offer.choices, seat]
}

it('breaks a first-day tie for a department opening without changing the decision', () => {
  const offers = [offer, lead, { ...lead, botId: 'another-lead' }]
  const selected = chooseEmployee(offers, [], now)
  expect(selected).toBe(lead)
  expect(offers.map((o) => o.botId)).toEqual(['sample', 'lead', 'another-lead'])
  expect(lead.choices.map((c) => c.kind)).toEqual(['wear', 'seat'])
  for (const choice of ['墨蓝', seat.label, '休息']) {
    const result = readDecision(lead, JSON.stringify({ choice, reason: '个人决定' }))
    expect(result).not.toBeNull()
    expect(result?.choice?.label).toBe(choice === '休息' ? undefined : choice)
  }
})

it('keeps roster order without both an uncovered department gap and its action', () => {
  for (const other of [
    { ...lead, department: undefined },
    { ...lead, department: { ...department, unassigned: 0 } },
    { ...lead, department: { ...department, requested: 1 } },
    { ...lead, choices: offer.choices },
    { ...lead, choices: [{ ...seat, id: 'seat/site/project/peer/0' }] }
  ]) {
    expect(chooseEmployee([offer, other], [], now)).toBe(offer)
  }
})

it('keeps the oldest activity first and breaks only equal timestamps', () => {
  const first = { ...run, at: yesterday }
  const second = { ...run, botId: lead.botId, at: yesterday }
  expect(chooseEmployee([lead, offer], [second], now)).toBe(offer)
  expect(chooseEmployee([lead, offer], [first, { ...second, at: yesterday + 1 }], now)).toBe(offer)
  expect(chooseEmployee([offer, lead], [first, second], now)).toBe(lead)
})

it('never bypasses the daily or cooldown limits or adds an ineligible candidate', () => {
  const earlier = { ...run, botId: lead.botId, at: now - 60 * 60_000 }
  expect(chooseEmployee([], [], now)).toBeUndefined()
  expect(chooseEmployee([lead], [earlier], now)).toBeUndefined()
  expect(chooseEmployee([offer, lead], [earlier], now)).toBe(offer)
  expect(chooseEmployee([lead], [{ ...run, at: now - 14 * 60_000 }], now)).toBeUndefined()
  expect(chooseEmployee([lead], [{ ...run, at: now - 15 * 60_000 }], now)).toBe(lead)
  const full = Array.from({ length: 12 }, (_, i) => ({
    ...run,
    botId: `other-${i}`,
    at: now - (i + 1) * 15 * 60_000
  }))
  expect(chooseEmployee([lead], full, now)).toBeUndefined()
})
