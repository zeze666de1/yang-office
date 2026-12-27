import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { BotGroupStore } from '../../../../bots/bot-group-store'
import { OrchestrationDb } from '../orchestration-db'
import { bindBotGroupProfile } from './bot-group-profile'

const opened = new Set<OrchestrationDb>()
const roots: string[] = []
afterEach(() => {
  for (const db of opened) {
    db.close()
  }
  opened.clear()
  for (const folder of roots.splice(0)) {
    rmSync(folder, { recursive: true, force: true })
  }
})

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'group-owner-'))
  roots.push(dir)
  return (id: string, homes: string[] = [], bots: string[] = []) => {
    const db = new OrchestrationDb(join(dir, 'orchestration.db'))
    opened.add(db)
    bindBotGroupProfile(db, {
      getProfileStorageDirectory: () => join(dir, 'profiles', id),
      getFolderWorkspaces: () => homes.map((x) => ({ id: x })),
      getBots: () => bots.map((x) => ({ id: x }))
    })
    return db
  }
}
function group(id: string): BotGroup {
  return {
    id,
    name: 'Team',
    hostId: 'local',
    revision: 1,
    createdAt: 10,
    members: [],
    folder: `group-${id}`,
    folderWorkspaceId: `home-${id}`,
    replyMode: { kind: 'mentions' }
  }
}
function message(id: string, groupId: string) {
  return {
    id,
    groupId,
    author: { kind: 'owner' as const },
    text: 'Earlier work',
    createdAt: 15,
    turns: [
      {
        operationId: `op-${id}`,
        botId: 'former',
        botName: 'Scout',
        avatar: null,
        agent: 'codex' as const,
        sessionId: 'bot-group-member-former'
      }
    ]
  }
}
describe('profile ownership of native group history', () => {
  it('keeps a saved project and its history alongside a newly created group on cold open', () => {
    const open = fixture()
    const original = open('local-default', ['home-archive'])
    original.db.exec('CREATE TABLE bot_groups(id TEXT PRIMARY KEY, record TEXT NOT NULL)')
    original.db
      .prepare('INSERT INTO bot_groups VALUES (?, ?)')
      .run('archive', JSON.stringify(group('archive')))
    const store = new BotGroupStore(original)
    store.append({ ...message('past', 'archive'), turns: [] })
    store.setSidebarOrder('archive', 8)
    store.put({ ...group('new'), name: 'Current project' })
    store.setSidebarOrder('new', 12)
    original.close()
    opened.delete(original)
    const reopened = open('local-default')
    expect(reopened.getBotGroup('archive').id).toBe('archive')
    const restored = new BotGroupStore(reopened)
    expect(restored.listing().map((g) => [g.id, g.sidebarOrder])).toEqual([
      ['archive', 8],
      ['new', 12]
    ])
    expect(restored.roomMessages('archive', undefined).map((m) => m.text)).toEqual(['Earlier work'])
    expect(restored.get('new').name).toBe('Current project')
    expect(restored.messages('new')).toEqual([])
  })

  it('keeps the original room after every member leaves, across two live connections and a reopen', () => {
    const open = fixture()
    const a = open('local-default')
    const first = new BotGroupStore(a)
    first.put({
      ...group('a'),
      members: [{ botId: 'former', sessionId: 'bot-group-member-former' }]
    })
    const m = first.append(message('note', 'a'), new Map([['op-note', 'context']]))
    first.bindWorker('worker', 'op-note')
    first.bindPeerMail('mail', 'op-note')
    first.put({ ...group('a'), revision: 2 })
    const b = open('second')
    const other = new BotGroupStore(b)
    expect(other.listing()).toEqual([])
    other.put(group('b'))
    expect(other.list().map((g) => g.id)).toEqual(['b'])
    expect(() => other.get('a')).toThrow('Group not found')
    expect(other.messages('a')).toEqual([])
    expect(other.roomMessages('a', undefined)).toEqual([])
    expect(other.message('note')).toBeNull()
    expect(other.operationMessage('op-note')).toBeNull()
    expect(other.pending()).toEqual([])
    expect(other.pendingContext('op-note')).toBeNull()
    expect(other.workerOperation('worker')).toBeNull()
    expect(other.peerMailOperation('mail')).toBeNull()
    expect(() => other.put({ ...group('a'), name: 'Replaced' })).toThrow('Group not found')
    expect(() => other.append(message('foreign', 'a'))).toThrow('Group not found')
    expect(() => other.deleteGroup('a')).toThrow('Group not found')
    other.delivered(['op-note'])
    b.updateBotGroupMessage({ ...m, text: 'Changed' })
    expect(first.list().map((g) => g.id)).toEqual(['a'])
    a.close()
    opened.delete(a)
    const reopened = open('local-default')
    // Knowledge can verify a local seat before the group list has been opened.
    expect(reopened.getBotGroup('a').id).toBe('a')
    expect(() => reopened.getBotGroup('b')).toThrow('Group not found')
    const back = new BotGroupStore(reopened)
    expect(back.get('a').members).toEqual([])
    expect(back.messages('a')[0]?.text).toBe('Earlier work')
    expect(back.pendingContext('op-note')).toBe('context')
    expect(back.workerOperation('worker')).toBe('op-note')
    expect(back.peerMailOperation('mail')).toBe('op-note')
    expect(() => back.get('b')).toThrow('Group not found')
  })
  it('migrates mixed old rows only from their own home, leaving unknown groups unclaimed', () => {
    const open = fixture()
    const b = open('second', ['home-b'], ['member-b'])
    b.db.exec('CREATE TABLE bot_groups(id TEXT PRIMARY KEY,record TEXT NOT NULL)')
    const insert = b.db.prepare('INSERT INTO bot_groups VALUES (?,?)')
    for (const id of ['a', 'b', 'unknown']) {
      insert.run(id, JSON.stringify(group(id)))
    }
    const old = {
      ...group('old'),
      folderWorkspaceId: undefined,
      folder: undefined,
      anchorSessionId: 'older',
      members: [{ botId: 'member-a', sessionId: 'bot-group-member-a' }]
    }
    insert.run('old', JSON.stringify(old))
    const second = new BotGroupStore(b)
    expect(second.list().map((g) => g.id)).toEqual(['b'])
    expect(second.legacy()).toEqual([])
    const a = open('local-default', ['home-a'], ['member-a'])
    const first = new BotGroupStore(a)
    expect(first.list().map((g) => g.id)).toEqual(['a'])
    expect(first.legacy().map((g) => g.id)).toEqual(['old'])
    first.put(group('old'))
    expect(first.get('old').folderWorkspaceId).toBe('home-old')
    expect(second.legacy()).toEqual([])
    expect(
      a.db
        .prepare('SELECT id FROM bot_groups WHERE profile_id IS NULL')
        .all()
        .map((r) => r.id)
    ).toEqual(['unknown'])
    expect(new BotGroupStore(open('second', ['home-a'])).list().map((g) => g.id)).toEqual(['b'])
  })
})
