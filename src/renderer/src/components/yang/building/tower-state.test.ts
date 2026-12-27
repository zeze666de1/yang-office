import { expect, it } from 'vitest'
import { staffCaption } from '../play/staff-caption'
import { guestIds, roomNotice } from './guests'
import type { Place } from './places'
import { towerSnapshot } from './tower-state'

const suite: Place = {
  id: 'boss',
  key: 'boss',
  title: '办公室',
  level: '顶楼',
  note: '会客',
  seats: [],
  action: 'phone'
}
const home = { ...suite, id: 'dept/ink', key: 'design', title: '画室', seats: ['tail', 'leaf'] }
const project = { ...suite, id: 'project', key: 'project', title: '项目大厅' }
const site = { ...project, id: 'site/a', projectId: 'a', title: '云船', seats: ['tail', 'leaf'] }
const input: Parameters<typeof towerSnapshot>[0] = {
  people: [
    { id: 'leaf', department: '画室', name: '画画', employment: 'temporary' },
    { id: 'tail', department: '画室', name: '画画', status: 'working' }
  ],
  places: [suite, home, project, site, { ...site, id: 'site/b', projectId: 'b' }],
  current: { ...home },
  seats: home.seats,
  growth: new Map(),
  requests: [],
  fresh: new Set(),
  muted: () => false,
  time: 40_000,
  calm: false,
  signals: [
    {
      room: 'branch',
      group: 'a',
      by: '',
      title: '云船 · 船帆',
      workerIds: ['tail'],
      working: ['旧名'],
      text: '私密任务细节',
      at: 30_001,
      unread: true
    }
  ]
}

it('brings a group question to the right visitor even with chatter off, then releases them', () => {
  const people = [{ ...input.people[0], followUpId: 'question-a' }, input.people[1]]
  const seats = guestIds(suite, people, new Set(), [], input.time, true)
  expect(seats).toEqual(['leaf'])
  const tower = towerSnapshot({ ...input, people, current: suite, seats })
  expect(tower.rooms.get('boss')?.people[0]).toMatchObject({
    status: '群里等你答',
    waiting: true,
    busy: false
  })
  expect(tower.rooms.get(home.id)?.people.map((p) => p.person.id)).toEqual(['tail'])
  expect(guestIds(suite, input.people, new Set(), [], input.time, true)).toEqual([])
})

it('keeps the visitor caption on the actionable record until only the roster count remains', () => {
  const person = { ...input.people[0], bubble: '1 件待答' }
  const file = { person: person.id, filename: '送水单.md', id: 'current', recorded: 2 }
  const files = [
    { ...file, person: 'tail', id: 'other' },
    file,
    { ...file, id: 'old', recorded: 1 }
  ]
  const question = { botId: 'tail', kind: 'question' as const, id: 'theirs' }
  const notice = roomNotice(person, [question], files, 1, [])
  expect(notice.handoff).toEqual({ kind: 'delivery', id: 'current' })
  const caption = staffCaption({ ...person, ...notice })
  expect(caption).toMatchObject({ request: false, delivery: file.filename, text: file.filename })
  expect(caption.detail).toContain(file.filename)
  expect(caption.detail).not.toContain(person.bubble)
  expect(staffCaption({ ...person, ...notice, status: 'permission' }).request).toBe(false)

  const waiting = { ...person, followUpId: 'group' }
  const own = { ...question, botId: person.id, id: 'mine' }
  const asked = roomNotice(waiting, [question, own], files, 1, [])
  expect(asked.handoff).toEqual({ kind: 'request', id: 'mine' })
  expect(staffCaption({ ...waiting, ...asked })).toMatchObject({
    request: true,
    delivery: undefined
  })
  expect(roomNotice(waiting, [question], files, 1, []).handoff).toEqual({
    kind: 'request',
    id: 'group'
  })
  expect(roomNotice(person, [question], files, 1, ['current'])).toEqual({ bubble: person.bubble })
  expect(roomNotice({ ...input.people[0], status: 'done' }, [], [], 1, []).handoff).toBeUndefined()
})

it('keeps same-name files distinct when an approval or another delivery is handled first', () => {
  const person = input.people[0]
  const latest = { id: 'new', person: person.id, recorded: 3, filename: '清单.md' }
  const files = [latest, { ...latest, id: 'previous', recorded: 2 }]
  const own = { id: 'permission', botId: person.id, kind: 'approval' as const }
  const opened: string[] = []
  expect(roomNotice(person, [own], files, 1, opened).handoff).toEqual({
    kind: 'request',
    id: 'permission'
  })
  expect(roomNotice(person, [], files, 1, opened).handoff).toEqual({ kind: 'delivery', id: 'new' })
  expect(opened).toEqual([])
  expect(roomNotice(person, [], files, 1, ['new']).handoff).toEqual({
    kind: 'delivery',
    id: 'previous'
  })
  expect(roomNotice(person, [], files, 2, ['new']).handoff).toBeUndefined()
})

it('uses stable employee IDs with the same alias, even across project topics', () => {
  const tower = towerSnapshot(input)
  expect(tower).toMatchObject({ people: 2, busy: 1, fairies: 1 })
  const desk = tower.rooms.get(home.id)
  expect(desk?.people.map((p) => [p.person.id, p.busy, p.fairy])).toEqual([
    ['tail', true, false],
    ['leaf', false, true]
  ])
  expect(desk?.people[0].status).toContain('云船 · 船帆')
  expect(JSON.stringify(desk)).not.toContain('私密任务细节')
  expect(tower.murmur?.room).toBe(home.id)
})

it('shows an actual visit in the current room once without duplicating jobs', () => {
  const view = towerSnapshot({ ...input, current: suite, seats: ['leaf'] })
  expect(view.rooms.get('boss')?.fairies).toBe(1)
  expect(view.rooms.get(home.id)?.fairies).toBe(0)
  expect(view.rooms.get(home.id)?.people).toHaveLength(1)
  expect(view.people).toBe(2)
  expect(view.murmur?.room).toBe('boss')
})

it('shows the project wing on the actual ground floor', () => {
  const view = towerSnapshot({ ...input, current: site, seats: site.seats })
  expect(view.rooms.get(project.id)?.people).toHaveLength(2)
  expect(view.rooms.get(home.id)?.people).toHaveLength(0)
  expect(view.people).toBe(2)
  expect(view.fairies).toBe(1)
})

it('stops chatter for quiet hours, a muted colleague or a pending answer', () => {
  expect(towerSnapshot({ ...input, muted: () => true }).murmur).toBeUndefined()
  expect(towerSnapshot({ ...input, time: 51_000 }).murmur).toBeUndefined()
  const wait = towerSnapshot({
    ...input,
    requests: [{ id: 'q', botId: 'tail', name: '画画', sessionId: 's', kind: 'approval' }]
  })
  expect(wait.rooms.get(home.id)?.people[0]).toMatchObject({
    waiting: true,
    status: '等你点头',
    busy: false
  })
  expect(wait.murmur).toBeUndefined()
  expect(wait.busy).toBe(0)
})

it('does not show a disconnected worker as live from an older transcript', () => {
  const person = { ...input.people[1], status: 'unknown' }
  const view = towerSnapshot({ ...input, people: [person] })
  expect(view.busy).toBe(0)
  expect(view.rooms.get(home.id)?.people[0].status).toBe('等重连')
  expect(view.murmur).toBeUndefined()
})

it('separates background monitoring from active work in the room and building', () => {
  const watcher = { ...input.people[1], status: 'monitoring' }
  const watching = towerSnapshot({ ...input, people: [watcher], signals: [] })
  expect(watching.busy).toBe(0)
  expect(watching.rooms.get(home.id)?.people[0]).toMatchObject({ status: '监看中', busy: false })
  expect(watching.murmur).toBeUndefined()
  const elsewhere = towerSnapshot({ ...input, people: [watcher] })
  expect(elsewhere.busy).toBe(1)
  expect(elsewhere.rooms.get(home.id)?.people[0].status).toContain('云船')
})
