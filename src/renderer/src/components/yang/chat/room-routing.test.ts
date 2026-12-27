// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'
import { addressedGroupDraft } from '@/components/bots/bot-group-room-tools'
import { useAppStore } from '@/store'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { botGroupAudience } from '../../../../../shared/bots/bot-group-mentions'
import { commitDirectory, currentDirectory } from '../company/directory-store'
import { cardOf, projectOf } from '../../../../../shared/yang-company/directory'
import { getKnowledgeContext } from '../knowledge/context'
import { addressedAnswer, officeRouting } from './room-routing'
import { carryProjectStateThroughIdentityChange } from '../../../../../shared/project/catalog/project-identity-succession'
import { projectHostSetupProjectionFromRepos } from '../../../../../shared/project/host-setup/project-host-setup-projection'
import { localProjectLink, projectRoomContext, withRoomSources } from './room-sources'

vi.mock('../knowledge/context', () => ({ getKnowledgeContext: vi.fn() }))
const members = [
  { id: 'design', name: '小砚', hostId: 'local', paused: false },
  { id: 'review', name: '小尺', hostId: 'local', paused: false }
] as const
const group: BotGroup = {
  id: 'team',
  name: '看稿',
  hostId: 'local',
  revision: 1,
  folder: 'room',
  folderWorkspaceId: 'workspace',
  createdAt: 1,
  members: members.map((m) => ({ botId: m.id, sessionId: `seat-${m.id}` })),
  replyMode: { kind: 'bot', botId: 'design' }
}
it('sends an async card to the asking seat even when the room has a different lead', () => {
  const seat = { groupId: group.id, botId: 'review', sessionId: 'seat-review' }
  const body = '> 小抄开头怎么称呼你？\n\n老板'
  const answer = addressedAnswer(group, members, seat, body)
  expect(answer).toContain(body)
  expect(botGroupAudience(answer!, group, members)).toEqual(['review'])
  expect(addressedAnswer(group, members, { ...seat, sessionId: 'old' }, body)).toBeNull()
  expect(addressedAnswer(group, members, { ...seat, groupId: 'other' }, body)).toBeNull()
  expect(addressedAnswer(group, members, seat, '> 改谁？\n\n@小砚 来看')).toBeNull()
  const thread = {
    id: 'proof',
    createdAt: 1,
    members: [{ botId: 'review', sessionId: 'proof-seat' }]
  }
  const split = { ...group, threads: [thread] }
  const assigned = { ...seat, threadId: thread.id }
  expect(addressedAnswer(split, members, assigned, body)).toBeNull()
  expect(addressedAnswer(split, members, { ...assigned, sessionId: 'proof-seat' }, body)).toContain(
    body
  )
})

const prior: BotGroupMessage = {
  id: 'p',
  groupId: 'team',
  sequence: 1,
  author: { kind: 'owner' },
  createdAt: 12,
  text: '第一版的依据',
  turns: [
    {
      botId: 'design',
      botName: '小砚',
      sessionId: 'seat-design',
      avatar: null,
      agent: 'codex',
      operationId: 'a',
      reply: '已阅'
    }
  ]
}
function route() {
  return officeRouting(currentDirectory(), group, group.id, members)
}

it('builds explicit project-room directions without adding a second mention', () => {
  const text = projectRoomContext({ id: group.id, name: '看稿 @设计' }, 'repo:hotel')
  expect(text).toBe(
    '项目房：看稿 ＠设计（groupId=team）\n关联项目：repo:hotel\n项目委托板和项目现场是房间入口，仅供定位。'
  )
  expect(text).not.toContain('@')
})

beforeEach(() => {
  const activeOrcaProfileId = useAppStore.getState().activeOrcaProfileId
  useAppStore.setState({ activeOrcaProfileId: 'local-routing-test' })
  const before = currentDirectory()
  vi.mocked(getKnowledgeContext).mockReset().mockResolvedValue({
    text: '引用里有 @小尺',
    references: [],
    unavailable: 0
  })
  return () => {
    if (currentDirectory() !== before) {
      commitDirectory(currentDirectory(), before)
    }
    useAppStore.setState({ activeOrcaProfileId })
  }
})
it('matches the local intent against only the recipient and the original room', async () => {
  const messages = [prior, { ...prior, threadId: 'other', text: '别的话题' }]
  const output = await route().prepare(group, '复核两版房卡', { messages, sessions: new Map() })
  expect(getKnowledgeContext).toHaveBeenCalledWith({
    personId: 'design',
    projectId: 'team',
    taskId: undefined,
    intent: '复核两版房卡',
    audience: 'project',
    previousText: prior.text
  })
  expect(output).toContain('引用里有 ＠小尺')
  expect(botGroupAudience(output, group, members)).toEqual(['design'])
})
it('steers without waiting for a source during a live turn', async () => {
  const draft = '改成蓝色'
  const output = await route().prepare(group, draft, {
    messages: [prior],
    sessions: new Map([['seat-design', { isWorking: true }]])
  })
  expect(getKnowledgeContext).not.toHaveBeenCalled()
  expect(output).toContain(draft)
  expect(botGroupAudience(output, group, members)).toEqual(['design'])
})
it('sends the instruction when retrieval is unavailable', async () => {
  vi.mocked(getKnowledgeContext).mockRejectedValueOnce(new Error('offline'))
  const output = await route().prepare(group, '@小尺 帮我复核')
  expect(output).toBe('@小尺 帮我复核')
  expect(botGroupAudience(output, group, members)).toEqual(['review'])
})

it('attaches only ready local folders of the bound native project and keeps the intended recipient', async () => {
  const directory = currentDirectory()
  const setup = {
    projectId: 'repo:hotel',
    hostId: 'local',
    setupState: 'ready',
    path: 'F:/班务/ @小尺 工坊'
  }
  const listHostSetups = vi
    .fn()
    .mockResolvedValue([
      setup,
      setup,
      { ...setup, hostId: 'server', path: '/remote' },
      { ...setup, connectionId: 'ssh', path: '/ssh' },
      { ...setup, projectId: 'other', path: '/another' },
      { ...setup, setupState: 'error', path: '/offline' }
    ])
  vi.stubGlobal('api', { projects: { listHostSetups } })
  try {
    const request = {
      directory,
      group,
      team: members,
      personId: 'design',
      addressed: '@小砚 读项目底稿',
      intent: '读项目底稿'
    }
    const body = await withRoomSources({ ...request, projectId: setup.projectId })
    expect(body.match(/工坊/g)).toHaveLength(1)
    expect(body).not.toMatch(/remote|another|offline|ssh/)
    expect(botGroupAudience(body, group, members)).toEqual(['design'])
    const projectBody = await withRoomSources({
      ...request,
      projectId: setup.projectId,
      projectRoom: true
    })
    expect(projectBody).toContain('项目房：看稿（groupId=team）')
    expect(projectBody).toContain('项目委托板')
    expect(projectBody).toContain('项目现场')
    expect(projectBody).not.toContain('设计工位')
    const checkIn = await withRoomSources({
      ...request,
      projectRoom: true,
      addressed: '@小砚 核算签到胸牌',
      intent: '核算签到胸牌'
    })
    expect(checkIn).toContain('核算签到胸牌')
    expect(checkIn).not.toMatch(/先打开|核对设计工位/)
    expect(botGroupAudience(checkIn, group, members)).toEqual(['design'])
    const explicit = await withRoomSources({
      ...request,
      projectRoom: true,
      addressed: '@小砚 核对设计工位',
      intent: '核对设计工位'
    })
    expect(explicit.match(/核对设计工位/g)).toHaveLength(1)
    expect(botGroupAudience(projectBody, group, members)).toEqual(['design'])
    const missing = await withRoomSources({ ...request, projectId: 'gone' })
    expect(missing).toContain('原项目未连接')
    expect(missing).not.toContain('工坊')
    expect(await withRoomSources(request)).not.toContain('项目目录')
    expect(listHostSetups).toHaveBeenCalledTimes(3)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('matches Orca succession without expanding a checkout to sibling registrations', () => {
  const repo = {
    id: 'alpha',
    path: 'F:/试验/原稿',
    displayName: '原稿',
    badgeColor: '#aaa',
    addedAt: 1
  }
  const initial = projectHostSetupProjectionFromRepos([repo])
  const owner = { owner: 'office', repo: 'example' }
  const promoted = projectHostSetupProjectionFromRepos([
    { ...repo, upstream: owner },
    { ...repo, upstream: owner, id: 'sibling', path: 'F:/另一份/原稿' }
  ])
  const succession = carryProjectStateThroughIdentityChange(promoted.projects, initial.projects)
  const legacy = { projectId: 'repo:alpha' }
  const link = localProjectLink(legacy, initial.setups)
  expect(link?.binding.projectSource).toEqual({ repoId: 'alpha', path: repo.path })
  const saved = { ...legacy, ...link?.binding }
  expect(succession.remappedProjectIds.get('repo:alpha')).toBe('github:office/example')
  for (const value of [legacy, saved, { ...saved, projectId: 'git:other' }]) {
    const resolved = localProjectLink(value, promoted.setups)
    expect(resolved?.binding.projectId).toBe(succession.remappedProjectIds.get('repo:alpha'))
    expect(resolved?.paths).toEqual([repo.path])
  }
  expect(localProjectLink(saved, promoted.setups.slice(1))).toBeUndefined()
  expect(localProjectLink({ projectId: 'git:other' }, promoted.setups)).toBeUndefined()
  const original = promoted.setups[0]!
  expect(
    localProjectLink(legacy, [original, { ...original, path: 'F:/不同/原稿' }])
  ).toBeUndefined()
  expect(
    localProjectLink(saved, [original, { ...original, path: 'f:\\试验\\原稿' }])?.paths
  ).toHaveLength(1)
})

it('resolves ordinary, topic and maintenance assignments to one registered checkout after promotion', async () => {
  const before = currentDirectory()
  const pinned = {
    ...projectOf(before, group),
    projectId: 'git:old-identity',
    projectSource: { repoId: 'alpha', path: 'F:/班务/原稿' }
  }
  commitDirectory(before, { ...before, projects: [pinned] })
  const setup = {
    hostId: 'local',
    setupState: 'ready',
    projectId: 'github:office/example',
    repoId: 'alpha',
    path: 'f:\\班务\\原稿'
  }
  const unrelated = [
    { ...setup, path: 'F:/班务/原稿副本' },
    { ...setup, repoId: 'other' },
    { ...setup, projectId: pinned.projectId, path: 'F:/第二份/原稿' },
    { ...setup, executionHostId: 'runtime:remote' },
    { ...setup, runtimeOwnerEnvironmentId: 'remote' },
    { ...setup, connectionId: 'ssh' },
    { ...setup, hostId: 'ssh:test' },
    { ...setup, setupState: 'error' }
  ]
  const listHostSetups = vi.fn().mockResolvedValue([...unrelated, setup])
  vi.stubGlobal('api', { projects: { listHostSetups } })
  try {
    const request = {
      directory: currentDirectory(),
      group,
      team: members,
      personId: 'design',
      addressed: '@小砚 读原稿',
      intent: '读原稿',
      taskId: 'thread'
    }
    for (const text of [
      await route().prepare(group, '请看原稿'),
      await withRoomSources({ ...request, projectId: pinned.projectId }),
      await withRoomSources({ ...request, projectId: setup.projectId })
    ]) {
      expect(text).toContain(setup.path)
      expect(text).not.toMatch(/副本|第二份/u)
      expect(botGroupAudience(text, group, members)).toEqual(['design'])
    }
    expect(await withRoomSources({ ...request, projectId: null })).not.toContain(setup.path)
    listHostSetups.mockResolvedValue(unrelated)
    const gone = await withRoomSources(request)
    expect(gone).toContain('原项目未连接')
    expect(gone).not.toContain('本群项目目录')
  } finally {
    vi.unstubAllGlobals()
  }
})

function withBadges(aliases: string[]) {
  const before = currentDirectory()
  commitDirectory(before, {
    ...before,
    cards: members.map((member, i) => ({ ...cardOf(before, member), alias: aliases[i] }))
  })
  return route()
}

it('keeps badge recipients identical in quote previews and native posts, preserving attached and quoted data', async () => {
  const routing = withBadges(['小灯塔', '小灯'])
  const data = [
    '“@小灯塔”',
    '`@小灯塔`',
    '> @小灯塔',
    '```\n@小灯塔\n```',
    '@"F:/资料/ @小灯塔 照片.png"',
    '@F:/文件/@小灯塔.png',
    '[Image](orca-image:photo1)'
  ].join('\n')
  const draft = `@小灯，查一下\n${data}`
  const preview = addressedGroupDraft(group, members, draft, 'design', routing)
  const post = await routing.prepare(group, draft, {
    messages: [prior],
    sessions: new Map([['seat-review', { isWorking: true }]])
  })
  expect(preview).toBe(post)
  expect(post.endsWith(data)).toBe(true)
  expect(botGroupAudience(post, group, members)).toEqual(['review'])
  expect(
    botGroupAudience(await routing.prepare(group, '@小灯塔、@小灯 请分头看'), group, members)
  ).toEqual(['design', 'review'])
  expect(botGroupAudience(await routing.prepare(group, '@everyone，开会'), group, members)).toEqual(
    ['design', 'review']
  )
  expect(botGroupAudience(await routing.prepare(group, '看看 “@小灯”'), group, members)).toEqual([
    'design'
  ])
})

it('refuses a duplicate badge or a badge colliding with another member’s native name instead of falling back to the lead', async () => {
  for (const aliases of [
    ['小灯', '小灯'],
    ['小灯', '小砚']
  ]) {
    const routing = withBadges(aliases)
    const draft = `@${aliases[1]}，查一下`
    expect(addressedGroupDraft(group, members, draft, 'design', routing)).toBeNull()
    await expect(routing.prepare(group, draft)).rejects.toThrow('有歧义')
  }
})

it('cannot redirect a quoted reply when the next word extends a name into another badge', async () => {
  const routing = withBadges(['小青', '小砚 看看'])
  expect(addressedGroupDraft(group, members, '看看 原图', 'design', routing)).toBeNull()
  await expect(routing.prepare(group, '@小青 看看 原图')).rejects.toThrow('有歧义')
})
