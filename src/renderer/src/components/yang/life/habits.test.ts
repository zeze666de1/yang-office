import { expect, it } from 'vitest'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { emptyDirectory, officeRoster } from '../../../../../shared/yang-company/directory'
import { growthMap } from '../growth/profile'
import { feeling } from '../growth/temperament'
import { staffCaption } from '../play/staff-caption'
import { habitOf, idleMood, roleOf } from './habits'
import { voice } from './stories'

// Five synthetic employees with the same name, shown together in a new department.
const ids = [
  '13942818-bd21-40ed-9eeb-aadd1f38d69c',
  'daa6a4c8-8601-4932-ae1b-302bc6ad492e',
  '4d2beeef-3f70-418b-b73b-a076e6bf916c',
  '7002b3ee-09b2-4e00-886a-6f531bfb226c',
  'ad115bae-2071-4c02-9cd0-62205c5b35cc'
]
const noon = new Date(2026, 11, 27, 12, 30).getTime()
const department = { id: 'meeting', name: '会务执行' }
const person = {
  id: ids[0],
  name: '小雨',
  department: department.name,
  departmentId: department.id
}

function roster(order: string[], quiet = false, muted: string[] = [], pending = true) {
  const directory = emptyDirectory()
  directory.departments.push(department)
  const bots = [...order, 'owner'].map((id) => makeTestBot({ id, name: '小雨' }))
  for (const bot of bots) {
    directory.cards.push({
      botId: bot.id,
      alias: '',
      departmentId: bot.id === 'owner' ? 'ops' : department.id,
      position: bot.id === ids[0] ? 'director' : 'member',
      employment: 'regular'
    })
  }
  const people = officeRoster(directory, bots, [])
  const company = {
    people,
    bots,
    directory,
    groups: [],
    state: 'ready' as const,
    problem: undefined
  }
  return growthMap(
    people,
    company,
    [],
    {
      quiet,
      muted,
      temporary: false,
      costumes: { [`local:${ids[0]}`]: { avatar: 2, accessory: 'moon' } }
    },
    noon,
    pending ? [{ botId: 'owner', kind: 'question' }] : []
  )
}

it('keeps the five sample labels distinct while an unrelated request silences all asides', () => {
  const cards = roster(ids)
  const again = roster(ids.toReversed())
  const labels = ids.map((id) => {
    const card = cards.get(id)!
    expect(roleOf(card)).toBe(10)
    expect(card.aside).toBe('')
    expect(card.bubble).toBeUndefined()
    expect(card.interests).toEqual([])
    expect(card.trait).toBe(voice(person)[0])
    expect(card.mood).toBe(again.get(id)?.mood)
    expect(idleMood({ ...person, id, name: '改名后' }, noon + 120_000)).toBe(card.mood)
    expect(staffCaption(card).text).toBe(card.mood)
    return card.mood
  })
  expect(new Set(labels).size).toBe(ids.length)
  expect(labels).not.toContain('想吃布丁')
  expect(cards.get(ids[0])).toMatchObject({ avatar: 2, accessory: 'moon' })
  expect(staffCaption(cards.get('owner')!).text).toBe('等你答')
})

it('retains the complete dialogue and existing controls for quiet and muted colleagues', () => {
  const normal = roster(ids, false, [], false)
  const silent = roster(ids, true, [], false)
  const muted = roster(ids, false, [ids[0]], false)
  for (const id of ids) {
    const card = normal.get(id)!
    const habit = habitOf(card, card.mood)!
    expect(habit.index).toBe(3)
    expect(card.aside).toBe(habit.line)
    expect(voice(card).slice(1, 4)).toEqual([habit.line, habit.reply, habit.ending])
    expect(silent.get(id)?.aside).toBe('')
    expect(silent.get(id)?.mood).toBe(card.mood)
  }
  expect(muted.get(ids[0])?.aside).toBe('')
  expect(muted.get(ids[1])?.aside).toBeTruthy()
})

it('leaves role-specific lunch and night habits, work priority, and explicitly supplied moods intact', () => {
  expect(idleMood({ ...person, departmentId: 'design' }, noon)).toBe('配菜色')
  expect(
    idleMood({ ...person, departmentId: 'design' }, new Date(2026, 11, 27, 22).getTime())
  ).toBe('捡月色')
  expect(feeling({ ...person, status: 'unknown' }, [], [], noon)).toBe('等重连')
  expect(feeling({ ...person, status: 'working' }, [], [], noon)).toBe('正专心')
  expect(feeling({ ...person, status: 'paused' }, [], [], noon)).toBe('暂停中')
  expect(feeling({ ...person, bubble: '待授权' }, [], [], noon)).toBe('等你点头')
  expect(feeling({ ...person, bubble: '待答' }, [], [], noon)).toBe('巴望回音')
  expect(feeling(person, [], [], noon, noon - 60_000)).toBe('碰见搭档')
  const supplied = { ...person, mood: '想吃布丁' }
  expect(staffCaption(supplied).text).toBe(supplied.mood)
  expect(habitOf(supplied, supplied.mood)?.line).toBe('饭后甜点单独占一个胃，对吧？')
  expect(staffCaption({ ...supplied, handoff: { kind: 'delivery', id: 'one' } }).text).toBe(
    '递交件'
  )
})

it('keeps personal break dialogue available by day and night even when the roster is reordered', () => {
  for (const hour of [9, 12, 15, 23]) {
    const now = new Date(2026, 11, 27, hour, 30).getTime()
    const moods = ids.map((id) => {
      const employee = { ...person, id }
      const mood = idleMood(employee, now)
      expect(idleMood({ ...employee, name: '改名' }, now)).toBe(mood)
      const story = habitOf(employee, mood)!
      expect(voice({ ...employee, mood, aside: story.line }).slice(1, 4)).toEqual([
        story.line,
        story.reply,
        story.ending
      ])
      return mood
    })
    expect(new Set(moods).size).toBeGreaterThan(1)
  }
})
