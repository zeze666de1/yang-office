import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { emptyDirectory, officeRoster } from '../../../../../shared/yang-company/directory'
import type { Cube } from '../cube/navigation'
import type { SessionRow } from './history'
import type { Workshop } from './use-workshop'

export function fixtureBot(id: string, name: string) {
  return makeTestBot({ id, name, folder: id, folderWorkspaceId: `workspace-${id}` })
}

export function fixtureRoom(id: string, name: string, bots: Bot[]): BotGroup {
  return {
    id,
    name,
    hostId: 'local',
    revision: 1,
    createdAt: 1,
    folder: id,
    folderWorkspaceId: `workspace-${id}`,
    members: bots.map((b) => ({ botId: b.id, sessionId: `${id}-${b.id}` })),
    replyMode: { kind: 'bot', botId: bots[0].id }
  }
}

export function fixtureReport(
  group: BotGroup,
  bot: Bot,
  operationId: string,
  sequence: number,
  createdAt: number,
  text: string,
  answer: string
): SessionRow {
  const turn: SessionRow['turn'] = {
    operationId,
    botId: bot.id,
    botName: bot.name,
    sessionId: group.members.find((m) => m.botId === bot.id)?.sessionId ?? bot.id,
    avatar: bot.avatar,
    agent: bot.agent,
    outcome: 'success',
    reply: answer
  }
  return {
    room: group.id,
    post: {
      id: `fixture-${operationId}`,
      groupId: group.id,
      sequence,
      createdAt,
      text,
      author: { kind: 'owner' },
      turns: [turn]
    },
    turn,
    answer
  }
}

export function fixtureWorkshop(
  bots: Bot[],
  room: BotGroup,
  options: {
    directory?: Workshop['company']['directory']
    groups?: BotGroup[]
    department?: string
    departmentId?: string
    items?: Workshop['items']
    deliveries?: Workshop['deliveries']
    rows?: Workshop['rows']
  } = {}
): Workshop {
  const {
    groups = [room],
    directory = emptyDirectory(),
    department = '试制组',
    departmentId = 'production',
    items = [],
    deliveries = [],
    rows = []
  } = options
  const people = officeRoster(directory, bots, groups).map((person) =>
    person.profile.departmentId
      ? person
      : {
          ...person,
          department,
          profile: {
            ...person.profile,
            departmentId,
            position: 'member' as const,
            employment: 'regular' as const
          },
          seated: true
        }
  )
  const noop = () => undefined
  const channel: Workshop['channel'] = {
    data: { group: room, messages: rows.map((r) => r.post), hasEarlier: false },
    apply: noop,
    refresh: noop,
    loadEarlier: noop
  }
  return {
    bot: bots[0],
    main: room,
    room,
    threadId: undefined,
    items,
    deliveries,
    rows,
    company: {
      bots,
      people,
      groups,
      directory,
      state: 'ready',
      groupsLoaded: true,
      problem: undefined
    },
    channel,
    news: channel,
    newsProblem: null,
    checkingTools: false,
    loading: false,
    revision: 0,
    refresh: noop,
    problems: [],
    unresolved: []
  }
}

export function fixtureCube(groups: BotGroup[], go: Cube['go']): Cube {
  const noop = () => undefined
  return {
    inbox: { deliveries: [], issues: [], deskLoaded: true, requests: [], pending: new Set() },
    groups,
    growth: new Map(),
    names: new Map(),
    rooms: [],
    people: [],
    places: [],
    signals: [],
    questions: [],
    waiting: [],
    fresh: [],
    visit: noop,
    open: noop,
    close: noop,
    back: noop,
    chat: noop,
    go
  }
}
