import { expect, it } from 'vitest'
import type { BotGroup } from '../bots/bot-group'
import { emptyDirectory, projectOf } from '../yang-company/directory'
import { knowledgeRoom } from './room'

it('uses the parent grant for a topic and rejects unrelated rooms, nonmembers and released seats', () => {
  const group: BotGroup = {
    id: 'g',
    name: 'project',
    hostId: 'local',
    revision: 1,
    folder: 'work',
    folderWorkspaceId: 'w',
    createdAt: 1,
    members: [
      { botId: 'a', sessionId: '1' },
      { botId: 'b', sessionId: '2' }
    ],
    replyMode: { kind: 'all' },
    threads: [{ id: 't', createdAt: 2, members: [{ botId: 'a', sessionId: '3' }] }]
  }
  const groups = [group, { ...group, id: 'another', threads: [] }]
  const dir = emptyDirectory()
  const fromCounter = { personId: 'a', projectId: 't' }
  const target = { personId: 'a', projectId: 'g', taskId: 't' }
  expect(knowledgeRoom(groups, dir, fromCounter)).toEqual(target)
  expect(knowledgeRoom(groups, dir, target)).toEqual(target)
  expect(knowledgeRoom(groups, dir, { ...target, taskId: 'removed' })).toBeNull()
  const external: BotGroup = {
    ...group,
    remoteMembers: [
      {
        botId: 'guest',
        environmentId: 'other',
        computer: 'remote',
        chatSessionId: 'other',
        name: 'Remote',
        avatar: null,
        agent: 'codex',
        joinedAfter: 0
      }
    ]
  }
  expect(knowledgeRoom([external], dir, target)).toBeNull()
  expect(knowledgeRoom(groups, dir, { ...fromCounter, personId: 'b' })).toBeNull()
  expect(knowledgeRoom(groups, dir, { ...target, projectId: 'another' })).toBeNull()
  expect(knowledgeRoom(groups, dir, { ...fromCounter, projectId: 'missing' })).toBeNull()
  const released = [{ ...group.members[0]!, at: 2, handover: 'done' }]
  const projects = [{ ...projectOf(dir, group), released }]
  expect(knowledgeRoom(groups, { ...dir, projects }, fromCounter)).toBeNull()
})
