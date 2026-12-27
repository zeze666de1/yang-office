import { afterEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { makeTestBot } from '../../shared/bots/bot.test-fixture'
import { deliveryLinks } from '../../shared/yang-delivery-links'
import { beijingDay } from '../../shared/yang-history'
import {
  getOrcaProfileDirectory,
  initOrcaProfilePaths
} from '../orca-profiles/profile-storage-paths'
import { Store } from '../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../persistence/persistence-test-harness'
import { handleDiscovery } from './yang-discovery'
import { handleHistory } from './yang-history'

const bulletinTime = Date.parse('2026-01-01T00:00:00+08:00')
let base = ''
afterEach(async () => {
  vi.useRealTimers()
  await closeTestStores()
  if (base) {
    await rm(base, { recursive: true, force: true, maxRetries: 3 })
    base = ''
  }
})

async function fixture() {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-archive-')))
  const root = join(base, 'viewer')
  await mkdir(root)
  installFakeAppEnvironment({ getPath: () => root })
  initOrcaProfilePaths()
  const profile = getOrcaProfileDirectory('local-default')
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  return { root, profile, store }
}

it('pages only the selected employee’s visible archive and refuses a stale page after replacement', async () => {
  const { store, root } = await fixture()
  store.saveBot(makeTestBot({ id: 'reviewer' }))
  const folder = join(root, 'yang-office-import')
  await mkdir(folder)
  const path = join(folder, 'history.json')
  const row = { role: 'assistant', timestamp: null, text: '其他记录' }
  await writeFile(
    path,
    JSON.stringify({
      format: 'yang-office-history-v1',
      summary: { journalAvailable: true },
      chats: [
        { botId: 'other', messages: [row] },
        {
          botId: 'reviewer',
          messages: [
            { ...row, role: 'system' },
            ...Array.from({ length: 13 }, (_, index) => ({ ...row, text: `私聊-${index}` }))
          ]
        }
      ],
      files: [{ file: 'hidden', status: 'blocked' }]
    })
  )
  const botId = 'reviewer'
  const result = await handleHistory(store, { botId })
  expect(result).toMatchObject({ status: 'ok', total: 13, start: 1 })
  if (result.status !== 'ok') {
    throw new Error('Expected an archive page')
  }
  const previous = { botId, revision: result.revision, window: { kind: 'before', at: 1 } }
  await expect(handleHistory(store, previous)).resolves.toMatchObject({
    status: 'ok',
    rows: [{ text: '私聊-0' }]
  })
  await expect(handleHistory(store, { botId: 'other' })).resolves.toEqual({ status: 'unavailable' })
  await writeFile(path, '{}')
  await expect(handleHistory(store, previous)).resolves.toEqual({ status: 'changed' })
})

it('merges aliases of one original per reply and never restores a conflicting grant', async () => {
  const { store, root } = await fixture()
  const botId = 'reviewer'
  store.saveBot(makeTestBot({ id: botId }))
  const folder = join(root, 'yang-office-import')
  await mkdir(folder)
  const resolvedPath = join(base, 'review copy.txt')
  await writeFile(resolvedPath, 'copy')
  const url = pathToFileURL(resolvedPath)
  const text = `[original](${url.href}) [alternate](${url.pathname})`
  const proof = {
    status: 'readable',
    resolvedPath,
    bytes: 4,
    sha256: createHash('sha256').update('copy').digest('hex')
  }
  const links = deliveryLinks({ reply: text }).map(({ path }) => ({ ...proof, file: path }))
  expect(links).toHaveLength(2)
  async function read(files: unknown[]) {
    await writeFile(
      join(folder, 'history.json'),
      JSON.stringify({
        format: 'yang-office-history-v1',
        summary: { journalAvailable: true },
        chats: [{ botId, messages: [{ role: 'assistant', timestamp: null, text }] }],
        files
      })
    )
    const result = await handleHistory(store, { botId })
    if (result.status !== 'ok') {
      throw new Error('Expected an archive page')
    }
    return result.rows[0].files
  }
  expect(await read(links)).toMatchObject([{ slot: 0, state: 'current' }])
  const conflict = { ...links[1], sha256: '0'.repeat(64) }
  expect(await read([links[0], conflict, ...links])).toBeUndefined()
  expect(await read([...links, { ...links[0], status: 'blocked' }])).toBeUndefined()
})

it('rejects stale bulletin versions and durably revokes the folder grant without touching the issue', async () => {
  const { store, profile } = await fixture()
  vi.useFakeTimers({ toFake: ['Date'], now: bulletinTime })
  const preference = join(profile, 'yang-discovery.json')
  const directory = join(base, '日报')
  await mkdir(directory)
  const path = join(directory, `${beijingDay(bulletinTime)}.md`)
  await writeFile(path, '简报原版')
  await writeFile(preference, JSON.stringify({ directory }))
  const result = await handleDiscovery(store, { action: 'read' })
  expect(result).toMatchObject({ status: 'ready', text: '简报原版' })
  if (result.status !== 'ready') {
    throw new Error('Expected a bulletin')
  }
  await writeFile(path, '简报修订')
  await expect(
    handleDiscovery(store, { action: 'reveal', version: result.version })
  ).resolves.toEqual({ status: 'changed' })
  await expect(handleDiscovery(store, { action: 'forget' })).resolves.toEqual({
    status: 'unlinked'
  })
  await expect(handleDiscovery(store, { action: 'read' })).resolves.toEqual({ status: 'unlinked' })
  expect(JSON.parse(await readFile(preference, 'utf8'))).toEqual({ directory: null })
  expect(await readFile(path, 'utf8')).toBe('简报修订')
})

it('keeps a revised daily file within its own company and never falls back to yesterday', async () => {
  const { store, profile } = await fixture()
  vi.useFakeTimers({ toFake: ['Date'], now: bulletinTime })
  const directory = join(base, '简报')
  const other = createSqliteTestStore(Store, { dataFile: join(base, 'other', 'data.json') })
  const read = { action: 'read' }
  const today = beijingDay(bulletinTime)
  const path = join(directory, `${today}.md`)
  await mkdir(directory)
  await writeFile(join(directory, `${beijingDay(bulletinTime - 86_400_000)}.md`), '旧日资料')
  await expect(handleDiscovery(store, read)).resolves.toEqual({ status: 'unlinked' })
  await writeFile(join(profile, 'yang-discovery.json'), JSON.stringify({ directory }))
  await expect(handleDiscovery(store, read)).resolves.toEqual({ status: 'missing' })
  await writeFile(path, '  ')
  await expect(handleDiscovery(store, read)).resolves.toEqual({ status: 'empty' })
  await writeFile(path, '甲稿')
  const first = await handleDiscovery(store, read)
  if (first.status !== 'ready') {
    throw new Error('Expected the first bulletin')
  }
  await expect(handleDiscovery(other, read)).resolves.toEqual({ status: 'unlinked' })
  await writeFile(path, '乙稿')
  const revised = await handleDiscovery(store, read)
  expect(revised).toMatchObject({ status: 'ready', day: today, text: '乙稿' })
  expect(revised).not.toMatchObject({ version: first.version })
  await expect(handleDiscovery(store, read)).resolves.toEqual(revised)
  await rm(path)
  await expect(handleDiscovery(store, read)).resolves.toEqual({ status: 'missing' })
})
