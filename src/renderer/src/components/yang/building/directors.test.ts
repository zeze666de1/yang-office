import { expect, it } from 'vitest'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { emptyDirectory, officeRoster } from '../../../../../shared/yang-company/directory'
import type { RoomSignal } from '../chat/room-signals'
import { growthMap, type Experience } from '../growth/profile'
import { locateRoom, projectOnBoard } from './directors'
import { spaces } from './places'

function office(secondIsDirector = true) {
  const directory = emptyDirectory()
  const bots = ['a/1', 'a', 'helper'].map((id) => makeTestBot({ id, name: id }))
  for (const bot of bots) {
    directory.cards.push({
      botId: bot.id,
      alias: '小蓝',
      position: bot.id === 'a/1' || (bot.id === 'a' && secondIsDirector) ? 'director' : 'member',
      departmentId: 'design',
      employment: 'regular'
    })
  }
  const people = officeRoster(directory, bots, [])
  const company = {
    directory,
    people,
    bots,
    groups: [],
    groupsLoaded: true,
    state: 'ready' as const,
    problem: undefined
  }
  const growth = growthMap(people, company, [], { quiet: false, muted: [], temporary: false }, 1)
  const places = spaces(company, people)
  return { places, growth, ...locateRoom(places, 'dept/design', growth) }
}

it('keeps same-name offices bound to employee IDs until the director leaves the role', () => {
  const { places, offices, department, growth } = office()
  expect(offices.map((room) => room.seats)).toEqual([['a/1'], ['a']])
  expect(offices[0].title).not.toBe(offices[1].title)
  expect(places.some((p) => p.parent)).toBe(false)
  expect(department.seats).toEqual(['a/1', 'a', 'helper'])
  expect(locateRoom(places, 'dept/hr', growth).offices).toEqual([])
  expect(locateRoom(places, 'boss', growth).offices).toEqual([])

  const renamed = new Map(growth)
  renamed.set('a', { ...growth.get('a')!, name: '改名后' })
  const savedRoom = offices[1].id
  expect(locateRoom(places, savedRoom, renamed).place.title).toContain('改名后')

  const next = office(false)
  expect(locateRoom(next.places, savedRoom, next.growth).place).toBe(next.department)
})

it('follows only this employee’s active topic and excludes released and archived seats', () => {
  const card = office().growth.get('a')!
  const room: Experience = {
    id: 'g',
    groupId: 'g',
    name: '在组',
    seated: true,
    archived: false,
    released: false,
    lead: true,
    files: []
  }
  const signal: RoomSignal = {
    group: 'g',
    room: 'thread',
    title: '现场',
    by: '',
    text: '',
    at: 1,
    working: ['小蓝'],
    workerIds: ['a'],
    unread: false
  }
  const topic = { ...room, id: signal.room, name: signal.title }
  const member = { ...card, rooms: [room, topic] }
  expect(projectOnBoard(member, [signal], 'g')).toMatchObject({ id: 'thread', working: true })
  expect(projectOnBoard({ ...member, status: 'unknown' }, [signal])?.working).toBe(false)

  const namesake = { ...signal, workerIds: ['a/1'] }
  expect(projectOnBoard(member, [namesake], 'g')).toMatchObject({ id: 'g', working: false })

  const formerMember = {
    ...card,
    rooms: [
      { ...room, archived: true },
      { ...topic, released: true }
    ]
  }
  expect(projectOnBoard(formerMember, [signal])).toBeUndefined()
})
