import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const require = createRequire(import.meta.url)
const { main } = require('./profile.cjs')
const { writeState, writeRooms } = require('./native-profile.cjs')
const {
  BOT_MEMORY_SEED,
  localBotHomeFilesystem,
  writeBotHome
} = require('../../../src/main/bots/bot-home.ts')
const { readBotPreamble } = require('../../../src/main/bots/bot-preamble.ts')
const { createBotMemoryJournal } = require('../../../src/main/bots/bot-memory-journal-runtime.ts')
const { fileEvidence } = require('./history.cjs')
const { HistoryReference } = require('../../../src/shared/yang-history.ts')
const { projectReference, historyBoundary, root: strictRoot } = require('./profile-files.cjs')
const {
  makeRecord,
  seedJournalDb
} = require('../../../src/main/ai-vault/scanners/orca-journal/session-scanner-orca-journal-seed.test-fixture.ts')
const roots = []
function newRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'yang-profile-'))
  roots.push(dir)
  return dir
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function fixture(dir, registeredPath = join(dir, 'old'), legacyRoom) {
  const source = join(dir, 'source')
  const home = join(source, 'bots', 'artist')
  const bot = {
    id: 'bot',
    name: 'Artist',
    folder: 'artist',
    folderWorkspaceId: 'w',
    hostId: 'local',
    agent: 'codex',
    avatar: null,
    createdAt: 1,
    updatedAt: 1,
    chatSessionId: 'chat',
    launch: { model: 'test', options: {} },
    paused: false
  }
  mkdirSync(home, { recursive: true })
  writeFileSync(join(home, 'bot.json'), JSON.stringify(bot))
  writeFileSync(join(home, 'SOUL.md'), 'Test artist\n')
  const folderWorkspaces = [{ id: 'w', folderPath: home, projectGroupId: 'p' }]
  if (legacyRoom) {
    const { folder, folderWorkspaceId } = legacyRoom.groups[0]
    const folderPath = join(source, 'bots', folder)
    mkdirSync(folderPath)
    folderWorkspaces.push({ id: folderWorkspaceId, folderPath, projectGroupId: 'p' })
  }
  writeState(source, {
    bots: [bot],
    projectGroups: [{ id: 'p', parentPath: join(source, 'bots'), name: 'Examples' }],
    folderWorkspaces,
    repos: [{ id: 'test', kind: 'folder', displayName: 'Test', path: registeredPath }],
    projects: [{ id: 'project', sourceRepoIds: ['test'] }],
    automations: [{ id: 'old' }]
  })
  writeRooms(source, legacyRoom ?? { groups: [], messages: [], sidebars: [] })
  if (legacyRoom) {
    // Recreate the pre-profile schema only in this freshly generated fixture.
    const db = new DatabaseSync(join(source, 'orchestration.db'))
    try {
      db.exec('DROP INDEX bot_groups_by_profile; ALTER TABLE bot_groups DROP COLUMN profile_id')
    } finally {
      db.close()
    }
  }
  return source
}
function simulatedHome(base) {
  const home = join(base, 'home')
  const appData = join(home, 'AppData', 'Roaming')
  for (const item of [
    join(home, '.orca'),
    join(home, '.orca-12345678'),
    join(appData, 'Orca'),
    join(appData, 'Yang Office')
  ]) {
    mkdirSync(item, { recursive: true })
    writeFileSync(join(item, 'sample.md'), 'do not use')
  }
  vi.spyOn(require('node:os'), 'homedir').mockReturnValue(home)
  vi.stubEnv('APPDATA', appData)
  return home
}
describe('offline transfer', () => {
  it('keeps opted-in memory in its own home across native seeding and journal catch-up', async () => {
    const base = newRoot()
    const source = fixture(base)
    const homes = join(base, 'offline-homes')
    renameSync(join(source, 'bots'), homes)
    const home = join(homes, 'artist')
    const notes = join(home, 'memory')
    mkdirSync(join(notes, 'journal'), { recursive: true })
    const index = '# Memory\n\n- Sample preference\n'
    const previous = '# Journal 2026-06\n- 2026-06-02 | item #2 | done | Previous\n'
    writeFileSync(join(home, 'MEMORY.md'), index)
    writeFileSync(join(notes, 'journal', '2026-06.md'), previous)
    writeFileSync(join(notes, 'journal', 'other.md'), 'ignored')
    writeFileSync(join(notes, '设计.md'), 'sample\npassword: sample-secret\n密钥：sample-key\n')
    for (const file of ['AGENTS.md', 'SOUL.md', 'credentials.md', 'secrets.json']) {
      writeFileSync(join(notes, file), 'not a note')
    }
    const args = ['--source', source, '--homes', homes]
    const plain = join(base, 'plain')
    await main(['migrate', ...args, '--target', plain])
    expect(readFileSync(join(plain, 'bots', 'artist', 'MEMORY.md'), 'utf8')).toBe(BOT_MEMORY_SEED)
    expect(readdirSync(join(plain, 'bots', 'artist', 'memory'))).toEqual([])
    const memory = {
      employees: 1,
      indexes: 1,
      nonSeedIndexes: 1,
      topics: 1,
      journals: 1,
      filtered: 1
    }
    expect(await main(['inspect', ...args, '--memory'])).toMatchObject({ memory })
    const target = join(base, 'new')
    const report = await main(['migrate', ...args, '--memory', '--target', target])
    expect(report).toMatchObject({ memory, verified: true, paused: 1, schedules: 0 })
    expect(JSON.stringify(report)).not.toContain('Sample preference')
    const folder = join(target, 'bots', 'artist')
    const topic = join(folder, 'memory', '设计.md')
    const journal = join(folder, 'memory', 'journal', '2026-06.md')
    expect(readdirSync(join(folder, 'memory')).sort()).toEqual(['journal', '设计.md'])
    expect(readdirSync(join(folder, 'memory', 'journal'))).toEqual(['2026-06.md'])
    expect(readFileSync(topic, 'utf8')).toMatch(/^sample\n/)
    expect(readFileSync(topic, 'utf8')).not.toMatch(/sample-secret|sample-key/)
    const bot = JSON.parse(readFileSync(join(folder, 'bot.json'), 'utf8'))
    const now = new Date(2026, 5, 5, 12).getTime()
    for (const number of [0, 3, 3]) {
      await writeBotHome(localBotHomeFilesystem, folder, bot)
      const preamble = await readBotPreamble(localBotHomeFilesystem, bot, folder)
      expect(preamble).toContain('Sample preference')
      const runtime = createBotMemoryJournal({
        bots: () => [bot],
        closedItems: async () =>
          number ? [{ number, title: 'New entry', status: 'done', links: [], closedAt: now }] : [],
        folder: () => folder,
        serialize: (_id, step) => step(),
        fs: localBotHomeFilesystem,
        now: () => now
      })
      runtime.itemsChanged([bot.id])
      await runtime.settled()
      expect(readFileSync(join(folder, 'MEMORY.md'), 'utf8')).toBe(index)
      expect(readFileSync(journal, 'utf8')).toBe(
        number ? `${previous}- 2026-06-05 | item #3 | done | New entry\n` : previous
      )
    }
    expect(readFileSync(join(notes, 'journal', '2026-06.md'), 'utf8')).toBe(previous)
    expect(readFileSync(join(notes, '设计.md'), 'utf8')).toContain('sample-secret')
  })
  it('retains a native seed without a memory source and refuses linked or mismatched homes', async () => {
    const base = newRoot()
    const source = fixture(base)
    const home = join(source, 'bots', 'artist')
    const args = ['migrate', '--source', source, '--memory', '--target']
    const target = join(base, 'seed')
    const report = await main([...args, target])
    expect(report.memory).toMatchObject({ employees: 0, indexes: 0 })
    expect(readFileSync(join(target, 'bots', 'artist', 'MEMORY.md'), 'utf8')).toBe(BOT_MEMORY_SEED)
    const blocked = join(base, 'blocked')
    linkSync(join(home, 'SOUL.md'), join(home, 'MEMORY.md'))
    await expect(main([...args, blocked])).rejects.toThrow('unlinked')
    renameSync(join(home, 'MEMORY.md'), join(home, 'old.md'))
    symlinkSync(base, join(home, 'memory'), process.platform === 'win32' ? 'junction' : 'dir')
    await expect(main([...args, blocked])).rejects.toThrow('no links')
    writeFileSync(join(home, 'bot.json'), '{"id":"someone-else"}')
    await expect(main([...args, blocked])).rejects.toThrow('bot home mismatch')
    expect(existsSync(blocked)).toBe(false)
  })
  it('only reconnects the explicitly selected original home and never uses it as a write root', async () => {
    const base = newRoot()
    const home = simulatedHome(base)
    const before = readFileSync(join(home, '.orca', 'sample.md'), 'utf8')
    const source = fixture(base, home)
    const target = join(base, 'company')
    const map = join(base, 'map.json')
    writeFileSync(map, JSON.stringify({ test: home }))
    expect(() => strictRoot(home)).toThrow('offline copy')
    expect(() => projectReference(home, join(base, 'elsewhere'))).toThrow('protected')
    const result = await main([
      'migrate',
      '--source',
      source,
      '--target',
      target,
      '--projects',
      map
    ])
    expect(result).toMatchObject({ linkedProjects: 1, paused: 1, verified: true })
    expect(await main(['verify', '--target', target])).toMatchObject({
      linkedProjects: 1,
      verified: true
    })
    expect(readFileSync(join(home, '.orca', 'sample.md'), 'utf8')).toBe(before)
    expect(
      await main(['migrate', '--source', source, '--target', join(base, 'unlinked')])
    ).toMatchObject({ linkedProjects: 0 })
    for (const blocked of [
      join(home, '.orca'),
      join(home, '.orca-12345678'),
      join(home, 'AppData', 'Roaming', 'Orca'),
      join(home, 'AppData', 'Roaming', 'Yang Office')
    ]) {
      expect(() => projectReference(blocked, blocked)).toThrow('protected')
      expect(() => historyBoundary(blocked)).toThrow('protected')
    }
    writeFileSync(map, JSON.stringify({ test: source }))
    await expect(
      main(['migrate', '--source', source, '--target', join(base, 'bad'), '--projects', map])
    ).rejects.toThrow('overlaps profile')
    const folder = join(base, 'project')
    mkdirSync(folder)
    writeFileSync(map, JSON.stringify({ test: folder }))
    await expect(
      main(['migrate', '--source', source, '--target', join(folder, 'bad'), '--projects', map])
    ).rejects.toThrow('overlaps profile')
  })
  it('allows a shared parent for evidence but never follows links or reads protected files', () => {
    const base = newRoot()
    const home = simulatedHome(base)
    const scope = historyBoundary(base)
    const good = join(base, 'ok.md')
    writeFileSync(good, 'sample')
    const duplicate = join(base, 'duplicate.md')
    const alias = join(base, 'alias')
    symlinkSync(home, alias, process.platform === 'win32' ? 'junction' : 'dir')
    expect(fileEvidence(good, scope).status).toBe('readable')
    expect(fileEvidence(join(home, '.orca', 'sample.md'), scope).status).toBe('blocked')
    expect(fileEvidence(join(alias, '.orca', 'sample.md'), scope).status).toBe('blocked')
    expect(() => projectReference(alias, alias)).toThrow()
    expect(() => historyBoundary(alias)).toThrow()
    expect(fileEvidence('//server/share/report.md', scope).status).toBe('outside')
    expect(() => historyBoundary('//server/share')).toThrow('absolute local')
    linkSync(good, duplicate)
    expect(fileEvidence(duplicate, scope).status).toBe('blocked')
  })
  it('indexes only visible assistant deliveries into the existing history file list', async () => {
    const base = newRoot()
    const home = simulatedHome(base)
    const source = fixture(base)
    const target = join(base, 'reading')
    const good = join(base, 'ordinary file.md')
    writeFileSync(good, 'sample')
    const pointer = (file) => `[doc](${pathToFileURL(file).href})`
    seedJournalDb(join(source, 'agent-session-domain.db'), [
      {
        record: makeRecord({ sessionId: 'chat', provider: 'devin', workspaceId: 'w' }),
        lastActivityAt: 1000,
        lastSequence: 3,
        messages: [
          { itemId: 'quoted', ordinal: 1, role: 'user', text: pointer(join(base, 'quoted.md')) },
          {
            itemId: 'reply',
            ordinal: 2,
            role: 'assistant',
            text: [
              good,
              good,
              join(home, '.orca', 'sample.md'),
              join(source, 'orca-profile-index.json')
            ]
              .map(pointer)
              .join('\n')
          },
          { itemId: 'request', ordinal: 3, role: 'user', text: 'done' }
        ]
      }
    ])
    const report = await main(['history', '--source', source, '--target', target, '--files', base])
    expect(report).toMatchObject({ links: 3, readable: 1, visibleChats: 1 })
    const saved = JSON.parse(readFileSync(join(target, 'history.json'), 'utf8'))
    expect(saved.format).toBe('yang-office-history-v1')
    expect(saved.files.map((file) => file.status)).toEqual(['readable', 'blocked', 'blocked'])
    expect(saved.files[0]).toMatchObject({
      resolvedPath: realpathSync.native(good),
      bytes: 6,
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/)
    })
  })
  it('binds optional history to this source and verifies it before publishing a new profile', async () => {
    const base = newRoot()
    const source = fixture(base)
    const target = join(base, 'company')
    const args = ['migrate', '--source', source, '--target', target]
    const file = join(base, 'delivery.md')
    writeFileSync(file, 'sample')
    seedJournalDb(join(source, 'agent-session-domain.db'), [
      {
        record: makeRecord({ sessionId: 'chat', provider: 'devin', workspaceId: 'w' }),
        lastActivityAt: 1000,
        lastSequence: 1,
        messages: [
          {
            itemId: 'reply',
            ordinal: 1,
            role: 'assistant',
            text: `[delivery](${pathToFileURL(file).href})`
          }
        ]
      }
    ])
    await expect(main([...args, '--files', base])).rejects.toThrow('requires --history')
    await expect(main([...args, '--history', '--files', file])).rejects.toThrow()
    expect(existsSync(target)).toBe(false)
    const result = await main([...args, '--history', '--files', base])
    expect(result).toMatchObject({
      verified: true,
      privateSessionsImported: 0,
      history: { visiblePrivateMessages: 1, readable: 1 }
    })
    const archive = join(target, 'yang-office-import', 'history.json')
    expect(JSON.parse(readFileSync(archive, 'utf8')).chats[0].botId).toBe('bot')
    writeFileSync(archive, '{}')
    await expect(main(['verify', '--target', target])).rejects.toThrow('history changed')
  })
  it('accepts several explicit folders without granting their common parent', async () => {
    const base = newRoot()
    const source = fixture(base)
    const folders = [join(base, 'one'), join(base, 'two words')]
    for (const folder of folders) {
      mkdirSync(folder)
    }
    const paths = [...folders, base].map((dir) => join(dir, 'report.md'))
    for (const file of paths) {
      writeFileSync(file, 'sample')
    }
    const reply = paths.map((file) => `[doc](${pathToFileURL(file).href})`)
    const mixed = pathToFileURL(paths[1]).pathname
    if (process.platform === 'win32') {
      reply.push(`[also](${mixed})`)
    }
    seedJournalDb(join(source, 'agent-session-domain.db'), [
      {
        record: makeRecord({ sessionId: 'chat', provider: 'devin', workspaceId: 'w' }),
        lastActivityAt: 1000,
        lastSequence: 1,
        messages: [{ itemId: 'reply', ordinal: 1, role: 'assistant', text: reply.join('\n') }]
      }
    ])
    const target = join(base, 'reading')
    const args = ['history', '--source', source, '--target', target, '--files']
    await expect(main([...args, folders[0] + delimiter])).rejects.toThrow('absolute local')
    expect(existsSync(target)).toBe(false)
    const report = await main([...args, folders.join(delimiter)])
    const { files } = JSON.parse(readFileSync(join(target, 'history.json'), 'utf8'))
    expect(HistoryReference.array().parse(files)).toEqual(files)
    expect(report).toMatchObject({ links: reply.length, readable: reply.length - 1 })
    expect(files[0].resolvedPath).toBe(realpathSync.native(paths[0]))
    expect(files[1].resolvedPath).toBe(realpathSync.native(paths[1]))
    expect(files[2].status).toBe('outside')
    expect(files[2]).not.toHaveProperty('resolvedPath')
    if (process.platform === 'win32') {
      expect(files[3]).toEqual({ ...files[1], file: decodeURIComponent(mixed) })
      expect(files[3].file).not.toBe(files[1].file)
    }
  })
  it.runIf(process.platform === 'win32')(
    'checks normalized drive links against every exclusion',
    () => {
      const base = newRoot()
      const home = simulatedHome(base)
      const source = fixture(base)
      const target = join(base, 'target')
      const alias = join(base, 'alias')
      symlinkSync(home, alias, 'junction')
      const blocked = [
        join(home, '.orca', 'sample.md'),
        join(home, 'AppData', 'Roaming', 'Yang Office', 'sample.md'),
        join(alias, '.orca', 'sample.md'),
        join(source, 'report.md'),
        join(target, 'report.md'),
        ...[
          'AGENTS.md',
          'CLAUDE.md',
          'SOUL.md',
          'MEMORY.md',
          'USER.md',
          'IDENTITY.md',
          'TOOLS.md',
          'HEARTBEAT.md',
          'bot.json'
        ].map((name) => join(home, name))
      ]
      for (const item of blocked) {
        const file = decodeURIComponent(pathToFileURL(item).pathname)
        expect(fileEvidence(file, [], [source, target])).toEqual({ file, status: 'unchecked' })
        expect(fileEvidence(file, [base], [source, target])).toEqual({ file, status: 'blocked' })
      }
      for (const file of [
        '//server/share/file',
        String.raw`\\server\share\file`,
        '/Z:/other/doc.md'
      ]) {
        expect(fileEvidence(file, [base])).toEqual({ file, status: 'outside' })
      }
    }
  )
  it('reconnects an explicit folder and restores a cold backup without reactivating the old company', async () => {
    const base = newRoot()
    const group = {
      id: 'review',
      name: 'Review',
      folder: 'review',
      folderWorkspaceId: 'review-home',
      hostId: 'local',
      revision: 1,
      createdAt: 1,
      members: [{ botId: 'bot', sessionId: 'review-artist' }],
      replyMode: { kind: 'mentions' },
      sidebarOrder: 7
    }
    const post = { author: { kind: 'owner' }, text: 'Original review', createdAt: 2, turns: [] }
    const messages = [{ id: 'first', groupId: group.id, sequence: 1, ...post }]
    const source = fixture(base, undefined, { groups: [group], messages, sidebars: [] })
    const original = join(source, 'orchestration.db')
    const before = readFileSync(original)
    const roomCounts = { groups: 1, memberships: 1, messages: 1 }
    const target = join(base, 'company')
    const backup = join(base, 'backup')
    const map = join(base, 'map.json')
    const project = join(base, 'work')
    mkdirSync(project)
    writeFileSync(map, JSON.stringify({ test: project }))
    expect(
      await main(['migrate', '--source', source, '--target', target, '--projects', map])
    ).toMatchObject({
      bots: 1,
      ...roomCounts,
      paused: 1,
      schedules: 0,
      excludedSchedules: 1,
      linkedProjects: 1,
      privateSessionsImported: 0,
      verified: true
    })
    expect(await main(['inspect', '--source', source])).toMatchObject({ schedules: 1, paused: 0 })
    expect(readFileSync(original).equals(before)).toBe(true)
    await main(['backup', '--source', target, '--target', backup])
    const restore = () => main(['restore', '--source', backup, '--target', target])
    await expect(restore()).rejects.toThrow('destination already exists')
    renameSync(target, join(base, 'previous'))
    await restore()
    expect(await main(['verify', '--target', target])).toMatchObject({
      verified: true,
      ...roomCounts,
      linkedProjects: 1
    })
    renameSync(target, join(base, 'restored'))
    writeFileSync(join(backup, 'profile', 'orca-profile-index.json'), '{}')
    await expect(restore()).rejects.toThrow('integrity')
    expect(existsSync(target)).toBe(false)
  })
  it('omits the host Codex links but keeps sessions and fallback copies through restore', async () => {
    const base = newRoot()
    vi.spyOn(require('node:os'), 'homedir').mockReturnValue(base)
    const company = join(base, 'company')
    const backup = join(base, 'backup')
    const home = join(company, 'codex-runtime-home', 'home')
    const type = process.platform === 'win32' ? 'junction' : 'dir'
    mkdirSync(home, { recursive: true })
    writeFileSync(join(company, 'orca-profile-index.json'), '{}')
    const host = join(base, '.codex', 'skills')
    mkdirSync(host, { recursive: true })
    writeFileSync(join(host, 'external.md'), 'external')
    symlinkSync(host, join(home, 'skills'), type)
    const sessions = join(home, 'sessions')
    const original = join(base, '.codex', 'sessions')
    mkdirSync(original)
    mkdirSync(sessions)
    writeFileSync(join(original, 'live.jsonl'), 'shared')
    linkSync(join(original, 'live.jsonl'), join(sessions, 'live.jsonl'))
    writeFileSync(join(original, 'mine.jsonl'), 'other')
    writeFileSync(join(sessions, 'mine.jsonl'), 'private')
    const bot = join(company, 'bots', 'writer')
    mkdirSync(join(bot, '.agents'), { recursive: true })
    mkdirSync(join(bot, 'skills'))
    writeFileSync(join(bot, 'skills', 'LOCAL.md'), 'preserved')
    symlinkSync(join(bot, 'skills'), join(bot, '.agents', 'skills'), type)
    mkdirSync(join(home, 'plugins'))
    writeFileSync(join(home, 'plugins', 'local.md'), 'local')
    writeFileSync(join(home, 'sessions.jsonl'), 'session')
    const save = () => main(['backup', '--source', company, '--target', backup])
    symlinkSync(host, join(home, 'hooks'), type)
    await expect(save()).rejects.toThrow('no links')
    renameSync(join(home, 'hooks'), join(base, 'wrong-link'))
    await expect(save()).resolves.toMatchObject({
      externalCodexLinks: 2,
      botSkillLinks: 1,
      verified: true
    })
    renameSync(company, join(base, 'old'))
    await main(['restore', '--source', backup, '--target', company])
    expect(readdirSync(home).sort()).toEqual(['plugins', 'sessions', 'sessions.jsonl'])
    expect(readdirSync(sessions)).toEqual(['mine.jsonl'])
    expect(readdirSync(join(bot, '.agents'))).toEqual([])
    expect(readFileSync(join(bot, 'skills', 'LOCAL.md'), 'utf8')).toBe('preserved')
    expect(readFileSync(join(sessions, 'mine.jsonl'), 'utf8')).toBe('private')
    expect(readFileSync(join(home, 'plugins', 'local.md'), 'utf8')).toBe('local')
    expect(readFileSync(join(home, 'sessions.jsonl'), 'utf8')).toBe('session')
  })
  it('does not import outstanding dispatches', async () => {
    const base = newRoot()
    const source = fixture(base)
    const db = new DatabaseSync(join(source, 'orchestration.db'))
    try {
      db.exec("INSERT INTO bot_group_worker_operations VALUES ('work','op')")
    } finally {
      db.close()
    }
    const target = join(base, 'blocked')
    await expect(main(['migrate', '--source', source, '--target', target])).rejects.toThrow(
      'unfinished'
    )
    expect(existsSync(target)).toBe(false)
  })
  it('detects changes to generated employee files before first launch', async () => {
    const base = newRoot()
    const source = fixture(base)
    const target = join(base, 'company')
    await main(['migrate', '--source', source, '--target', target])
    writeFileSync(join(target, 'bots', 'artist', 'AGENTS.md'), 'modified')
    await expect(main(['verify', '--target', target])).rejects.toThrow('employee files changed')
  })
  it('reads visible replies from the native journal without reviving forgotten or hidden messages', async () => {
    const base = newRoot()
    const source = fixture(base)
    const file = join(source, 'agent-session-domain.db')
    seedJournalDb(file, [
      {
        record: makeRecord({ sessionId: 'chat', provider: 'devin', workspaceId: 'w' }),
        lastActivityAt: 1000,
        lastSequence: 2,
        messages: [
          { itemId: 'hide', ordinal: 1, role: 'user', text: 'hidden' },
          { itemId: 'reply', ordinal: 2, role: 'assistant', text: 'visible', tailText: ' reply' }
        ]
      }
    ])
    const db = new DatabaseSync(file)
    try {
      db.exec("UPDATE journal_items SET hidden=1 WHERE item_id='hide'")
      const target = join(base, 'history')
      const report = await main(['history', '--source', source, '--target', target])
      expect(report.visiblePrivateMessages).toBe(1)
      const content = JSON.parse(readFileSync(join(target, 'history.json'), 'utf8'))
      expect(content.chats[0].messages[0].text).toBe('visible reply')
      db.exec(
        "INSERT INTO agent_session_store_meta(key,value) VALUES ('journal.forgotten-chat:chat','{}')"
      )
      expect(
        (await main(['history', '--source', source, '--target', join(base, 'other')])).visibleChats
      ).toBe(0)
    } finally {
      db.close()
    }
  })
  it('only checks links under an approved folder', () => {
    const base = newRoot()
    const file = join(base, 'report.md')
    writeFileSync(file, 'test')
    expect(fileEvidence(file).status).toBe('unchecked')
    expect(fileEvidence(join(base, '..', 'outside.md'), base).status).toBe('outside')
    expect(fileEvidence(join(base, 'gone.md'), base).status).toBe('missing')
    expect(fileEvidence(file, base)).toMatchObject({ status: 'readable', bytes: 4 })
  })
})
