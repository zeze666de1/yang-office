import { expect, it, vi } from 'vitest'
import type { BotGroup, BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { projectHostSetupProjectionFromRepos } from '../../../../../shared/project/host-setup/project-host-setup-projection'
import {
  emptyDirectory,
  projectOf,
  saveProject,
  type ProjectLink
} from '../../../../../shared/yang-company/directory'
import { localProjectLink } from '../chat/room-sources'
import type { SessionRow } from '../workshop/history'
import { isPracticeRequest, practice, roomsFor } from './lesson'

vi.mock('../company/directory-store', () => ({}))
vi.mock('../knowledge/context', () => ({}))

it('keeps a posted practice in activity after withdrawal without crediting a forwarded marker', () => {
  const turn: BotGroupTurn = {
    botId: 'learner',
    sessionId: 'seat',
    operationId: 'second',
    botName: '同事',
    avatar: null,
    agent: 'codex'
  }
  const group: BotGroup = {
    id: 'group',
    name: '试用项目',
    hostId: 'local',
    revision: 1,
    folder: 'test',
    folderWorkspaceId: 'work',
    createdAt: 1,
    replyMode: { kind: 'mentions' },
    members: [{ botId: turn.botId, sessionId: turn.sessionId }]
  }
  const source = {
    id: 'edition',
    person: 'teacher',
    room: 'original',
    author: '师傅',
    operation: 'first',
    original: 'F:/example.md',
    filename: 'example.md',
    bytes: 1,
    recorded: 2,
    adopted: 3
  }
  const seat = {
    group,
    roomId: group.id,
    personId: turn.botId,
    name: group.name,
    archived: false
  }
  const text = `@同事 ${practice(source, seat, '样件', '先核编号', '')}`
  const row: SessionRow = {
    turn,
    room: group.id,
    post: {
      id: 'test',
      sequence: 1,
      groupId: group.id,
      author: { kind: 'owner' },
      text,
      createdAt: 4,
      turns: [turn]
    },
    answer: null
  }
  expect(isPracticeRequest(group, row, [source])).toBe(true)
  expect(isPracticeRequest(group, row, [{ ...source, adopted: null }])).toBe(true)
  expect(isPracticeRequest(group, row, [{ ...source, adopted: 5 }])).toBe(true)
  expect(isPracticeRequest(group, row, [{ ...source, id: 'other' }])).toBe(false)
  expect(isPracticeRequest(group, row, [{ ...source, recorded: 5 }])).toBe(false)
  const forwarded = { ...row, post: { ...row.post, text: `转交 ${text}` } }
  expect(isPracticeRequest(group, forwarded, [source])).toBe(false)
  const other = { ...row, turn: { ...turn, botId: 'namesake' } }
  expect(isPracticeRequest(group, other, [source])).toBe(false)
  const former = { ...group, members: [], formerSessionIds: [turn.sessionId] }
  expect(isPracticeRequest(former, row, [source])).toBe(true)
  expect(isPracticeRequest({ ...former, formerSessionIds: [] }, row, [source])).toBe(false)
})

it('excludes the original project after group changes, checkout registration and promotion', () => {
  const room = (id: string): BotGroup => ({
    id,
    name: '同名项目',
    hostId: 'local',
    revision: 1,
    folder: id,
    folderWorkspaceId: id,
    createdAt: 1,
    members: [{ botId: 'a', sessionId: id }],
    replyMode: { kind: 'all' },
    threads: [{ id: `${id}-topic`, createdAt: 2, members: [{ botId: 'a', sessionId: `${id}t` }] }]
  })
  const source = room('old')
  const next = room('new')
  const path = 'F:/测试/原稿'
  const pinned = { projectId: 'git:old', projectSource: { repoId: 'alpha', path } }
  const legacy = { projectId: 'repo:alpha' }
  const promoted = { projectId: 'github:office/design' }
  const repo = {
    id: 'alpha',
    path,
    displayName: '原稿',
    badgeColor: '#aaa',
    addedAt: 1,
    upstream: { owner: 'office', repo: 'design' }
  }
  const { setups } = projectHostSetupProjectionFromRepos([
    repo,
    { ...repo, id: 'sibling', path: 'F:/另一份/原稿' }
  ])
  function candidates(a: ProjectLink, b: ProjectLink, live = false) {
    const empty = emptyDirectory()
    const one = saveProject(empty, source, { ...projectOf(empty, source), ...a })
    const both = saveProject(one, next, { ...projectOf(one, next), ...b })
    const resolve = (link: ProjectLink) => localProjectLink(link, setups)
    return roomsFor([source, next], both, 'a', source, live ? resolve : undefined).map(
      (s) => s.roomId
    )
  }
  expect(candidates(legacy, pinned)).toEqual([])
  expect(candidates(pinned, legacy)).toEqual([])
  expect(candidates(pinned, { projectId: 'git:old' })).toEqual([])
  const reconnected = {
    projectId: 'repo:new',
    projectSource: { repoId: 'new', path: 'f:\\测试\\原稿\\' }
  }
  expect(candidates(pinned, reconnected)).toEqual([])
  expect(candidates(legacy, reconnected, true)).toEqual([])
  expect(candidates(legacy, promoted, true)).toEqual([])
  expect(candidates(pinned, { projectId: 'repo:sibling' }, true)).toEqual([])
  expect(candidates(pinned, { projectId: 'repo:other' }, true)).toEqual(['new', 'new-topic'])
  expect(candidates({}, {})).toEqual(['new', 'new-topic'])
})
