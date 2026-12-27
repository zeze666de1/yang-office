import { expect, it } from 'vitest'
import type { BotGroup, BotGroupMessage, BotGroupTurn } from '../bots/bot-group'
import { botGroupAudience } from '../bots/bot-group-mentions'
import { collaborationDraft, groupHistory } from './collaboration'
import { assignRequest } from './dispatch'
import { projectContext } from './context'
import {
  cardOf,
  changeDepartment,
  changeProject,
  taskFor,
  changeSeat,
  isReleased,
  DirectorySchema,
  emptyDirectory,
  officeRoster,
  projectOf,
  saveCard,
  saveProject
} from './directory'

const roster = [
  { id: 'a', name: '设计主管' },
  { id: 'b', name: '质审主管' }
]
const group: BotGroup = {
  id: 'g1',
  name: '甲',
  hostId: 'local',
  revision: 1,
  folder: 'a',
  folderWorkspaceId: 'w',
  createdAt: 1,
  members: [
    { botId: 'a', sessionId: 'a1' },
    { botId: 'b', sessionId: 'b1' }
  ],
  replyMode: { kind: 'all' }
}
const dir = emptyDirectory()
const project = {
  ...projectOf(dir, group),
  leadId: 'a',
  brief: '复核原话',
  acceptance: '与原稿逐字对齐'
}

it('round-trips a pinned checkout, clearing it on unbinding and reassignment', () => {
  const projectSource = { repoId: 'alpha', path: 'F:/试验/原稿' }
  const legacy = { ...project, projectId: 'repo:alpha' }
  const stored = saveProject(dir, group, { ...legacy, projectSource })
  const saved = projectOf(DirectorySchema.parse(JSON.parse(JSON.stringify(stored))), group)
  expect(saved.projectSource).toEqual(projectSource)
  expect(DirectorySchema.parse(saveProject(dir, group, legacy)).projects[0]).toEqual(legacy)
  expect(changeProject(saved, 'branch', { projectId: undefined }).projectSource).toBeUndefined()
  expect(changeProject(saved, group.id, { projectId: 'new' }).projectSource).toBeUndefined()
  for (const path of ['相对目录', 'F:/示例\n@其他人']) {
    const invalid = { ...saved, projectSource: { ...projectSource, path } }
    expect(DirectorySchema.safeParse(saveProject(dir, group, invalid)).success).toBe(false)
  }
  expect(
    DirectorySchema.safeParse({ ...dir, projects: [{ ...saved, projectId: undefined }] }).success
  ).toBe(false)
})

const turn: BotGroupTurn = {
  botId: 'a',
  botName: '设计主管',
  operationId: 'turn',
  sessionId: 'a1',
  agent: 'codex',
  avatar: null,
  reply: '稿件一'
}
const message: BotGroupMessage = {
  id: 'm1',
  groupId: 'g1',
  sequence: 1,
  author: { kind: 'owner' },
  createdAt: 1,
  text: '检查',
  turns: [turn]
}

it('retains one identity through temporary staffing, two projects, archive, promotion and reload', () => {
  const card = {
    ...cardOf(dir, roster[0]),
    alias: '山茶',
    employment: 'temporary' as const,
    departmentId: 'design'
  }
  const assigned = saveCard(dir, roster, card)
  expect(() => changeDepartment(assigned, { id: 'design', name: '品牌' }, true)).toThrow()
  const other = { ...group, id: 'g2' }
  const seated = (d: typeof dir) => officeRoster(d, roster, [group, other])[0].seated
  const closed = { ...project, archivedAt: 5, handover: '同版交付见原群' }
  expect(() => saveProject(assigned, group, { ...closed, handover: '  ' })).toThrow()
  const one = saveProject(assigned, group, closed)
  expect(seated(one)).toBe(true)
  const two = saveProject(one, other, { ...closed, groupId: other.id })
  expect(seated(two)).toBe(false)
  const saved = saveCard(two, roster, { ...card, employment: 'regular' })
  const next = DirectorySchema.parse(JSON.parse(JSON.stringify(saved)))
  expect(seated(next)).toBe(true)
  expect(officeRoster(next, roster, [group])[0]).toMatchObject({
    id: 'a',
    name: '山茶',
    department: '品牌与空间'
  })
  expect(cardOf(next, { id: 'another', name: roster[0].name }).alias).toBe('')
  const returned = saveCard(next, roster, { ...cardOf(next, roster[0]), employment: 'temporary' })
  const reopened = DirectorySchema.parse(JSON.parse(JSON.stringify(returned)))
  expect(seated(reopened)).toBe(false)
  expect(cardOf(reopened, roster[0])).toEqual(card)
  expect(reopened.projects).toEqual(next.projects)
  expect(projectOf(next, { ...group, members: [group.members[1]] }).leadId).toBeNull()
  expect(DirectorySchema.safeParse({ ...next, cards: [card, card] }).success).toBe(false)
})

it('addresses only the selected native lead even with an all-members default and refuses invalid peers', () => {
  const text = collaborationDraft(group, roster, project, 'b')
  expect(botGroupAudience(text, group, roster)).toEqual(['a'])
  expect(text).toContain('质审主管')
  expect(() => collaborationDraft(group, roster, project, 'a')).toThrow()
  expect(() => collaborationDraft(group, roster, project, 'outsider')).toThrow()
  expect(() => collaborationDraft(group, roster, { ...project, archivedAt: 1 }, null)).toThrow()
  expect(() => collaborationDraft(group, roster, { ...project, groupId: 'g2' }, null)).toThrow()
})

it('round-trips separate instructions per thread and refuses to resolve a missing room to the main group', () => {
  const room = {
    ...group,
    threads: [
      {
        id: 'branch',
        createdAt: 2,
        members: [
          { botId: 'a', sessionId: 'a2' },
          { botId: 'b', sessionId: 'b2' }
        ]
      }
    ]
  }
  const next = changeProject({ ...project, due: '周五', projectId: 'project-1' }, 'branch', {
    brief: '第二稿'
  })
  const directory = DirectorySchema.parse(JSON.parse(JSON.stringify(saveProject(dir, room, next))))
  const result = projectOf(directory, room)
  expect(taskFor(result, room.id)).toEqual({
    brief: '复核原话',
    acceptance: '与原稿逐字对齐',
    due: '周五'
  })
  expect(taskFor(result, 'branch')).toEqual({ brief: '第二稿', acceptance: '', due: '' })
  expect(taskFor(result, 'new')).toEqual({ brief: '', acceptance: '', due: '' })
  const route = projectContext(directory, room, roster, 'branch')
  expect(route?.seats.map((seat) => seat.sessionId)).toEqual(['a2', 'b2'])
  expect(route?.leadId).toBe('a')
  expect(route?.projectId).toBe('project-1')
  expect(projectContext(directory, room, roster, 'deleted')).toBeNull()
  expect(projectContext(directory, room, [roster[0]])?.leadId).toBeNull()
  expect(
    projectContext(directory, room, [{ ...roster[0], paused: true }, roster[1]])?.leadId
  ).toBeNull()
  expect(
    projectContext(directory, room, [...roster, { ...roster[0], hostId: 'remote', paused: true }])
      ?.leadId
  ).toBe('a')
})

it('keeps a detached peer reply with the original request and session instead of the intervening post', () => {
  const peer = {
    ...turn,
    botId: 'b',
    sessionId: 'b1',
    operationId: 'handoff',
    botName: '复核人',
    workerDispatchIds: ['w1', 'w1']
  }
  const history = groupHistory(
    {
      group,
      hasEarlier: false,
      messages: [
        message,
        {
          ...message,
          id: 'peer',
          rootRequestId: message.id,
          sequence: 2,
          requester: { id: 'a', name: '主笔' },
          turns: [peer]
        },
        { ...message, id: 'unrelated', sequence: 3, turns: [] }
      ],
      replies: [{ order: { after: 3, reply: 1 }, turn: peer }]
    },
    group
  )
  expect(history.find((r) => r.id === 'handoff')).toMatchObject({
    from: '主笔',
    requestId: 'm1',
    workers: 1,
    botId: 'b'
  })
})

it('keeps work in the selected room and seat, deduplicates operations and hides withdrawn replies', () => {
  const data = {
    group,
    hasEarlier: false,
    messages: [
      message,
      { ...message, id: 'wrong-bot', turns: [{ ...turn, botId: 'b', operationId: 'mismatch' }] },
      { ...message, id: 'other', groupId: 'g2', turns: [{ ...turn, operationId: 'other' }] },
      { ...message, id: 'thread', threadId: 'branch', turns: [{ ...turn, operationId: 'branch' }] },
      {
        ...message,
        id: 'misrouted',
        turns: [{ ...turn, operationId: 'other-seat', sessionId: 'a2' }]
      },
      { ...message, id: 'dupe', sequence: 2 },
      {
        ...message,
        id: 'withdrawn',
        sequence: 3,
        turns: [{ ...turn, operationId: 'removed', revoked: true as const }]
      }
    ]
  }
  expect(groupHistory(data, group).map((r) => [r.id, r.answer])).toEqual([
    ['removed', null],
    ['turn', '稿件一']
  ])
  expect(groupHistory(data, group, 'branch')).toEqual([])
  expect(groupHistory(data, { ...group, id: 'g2' })).toEqual([])
})

it('scopes a released temporary desk to its original seat, never to a new chat or another group', () => {
  const card = { ...cardOf(dir, roster[1]), employment: 'temporary' as const, alias: '小山' }
  const directory = saveCard(
    saveCard(dir, roster, { ...cardOf(dir, roster[0]), alias: '小山' }),
    roster,
    card
  )
  const assigned = { ...project, projectId: 'native-project' }
  expect(() => changeSeat({ ...assigned, leadId: 'b' }, group, card, '交接', 1)).toThrow()
  expect(() => changeSeat(assigned, group, card, ' ', 1)).toThrow()
  const closed = changeSeat(assigned, group, card, '交给主笔', 1)
  const reloaded = DirectorySchema.parse(
    JSON.parse(JSON.stringify(saveProject(directory, group, closed)))
  )
  const saved = projectOf(reloaded, group)
  expect(saved.projectId).toBe('native-project')
  expect(officeRoster(reloaded, roster, [group])[1].seated).toBe(false)
  expect(officeRoster(reloaded, roster, [group, { ...group, id: 'other' }])[1].projectIds).toEqual([
    'other'
  ])
  expect(isReleased(saved, { ...group, members: [{ botId: 'b', sessionId: 'new' }] }, 'b')).toBe(
    false
  )
  expect(() => assignRequest(group, roster, saved, 'b', directory)).toThrow()
  const resumed = changeSeat(saved, group, card, null, 2)
  expect(isReleased(resumed, group, 'b')).toBe(false)
  expect(resumed.released?.[0]).toMatchObject({ handover: '交给主笔', restoredAt: 2 })
  expect(
    botGroupAudience(assignRequest(group, roster, resumed, 'b', directory).text, group, roster)
  ).toEqual(['a'])
})

it('gives an explicit single native addressee priority but keeps repairs and conflicts with the manager', () => {
  const team = [...roster, { id: 'gm', name: '总经理' }]
  const meeting = { ...group, members: [...group.members, { botId: 'gm', sessionId: 'gm1' }] }
  const request = { ...project, acceptance: '', brief: '今天能安排吗' }
  const ask = (text: string) => assignRequest(meeting, team, { ...request, brief: text }, null, dir)
  expect(ask('@质审主管 今天能安排吗').leadId).toBe('b')
  expect(ask('今天能安排吗').leadId).toBe('a')
  expect(() => ask('@everyone 今天能安排吗')).toThrow()
  expect(() => ask('@质审主管 @设计主管 今天能安排吗')).toThrow()
  expect(assignRequest(meeting, team, { ...request, kind: 'general' }, null, dir).leadId).toBe('gm')
  for (const kind of ['repair', 'structure', 'conflict'] as const) {
    const order = assignRequest(meeting, team, request, null, dir, kind)
    expect(botGroupAudience(order.text, meeting, team)).toEqual(['gm'])
    expect(() =>
      assignRequest(meeting, team, { ...request, brief: '请 @设计主管 开工' }, null, dir, kind)
    ).toThrow()
    expect(() => assignRequest(group, roster, request, null, dir, kind)).toThrow()
    expect(() =>
      assignRequest(meeting, [...roster, { ...team[2], paused: true }], request, null, dir, kind)
    ).toThrow()
  }
})
