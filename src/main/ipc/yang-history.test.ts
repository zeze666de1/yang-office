import { afterEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { makeTestBot } from '../../shared/bots/bot.test-fixture'
import { beijingDay } from '../../shared/yang-history'
import {
  getOrcaProfileDirectory,
  initOrcaProfilePaths
} from '../orca-profiles/profile-storage-paths'
import { Store } from '../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../persistence/persistence-test-harness'
import { handleDiscovery } from './yang-discovery'
import { handleHistory } from './yang-history'

let base = ''
afterEach(async () => {
  await closeTestStores()
  if (base) {
    await rm(base, { recursive: true, force: true, maxRetries: 3 })
    base = ''
  }
})

async function fixture() {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-archive-')))
  installFakeAppEnvironment({ getPath: () => base })
  initOrcaProfilePaths()
  const profile = getOrcaProfileDirectory('local-default')
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  return { profile, store }
}

it('pages only the selected employee’s visible archive and refuses a stale page after replacement', async () => {
  const { store } = await fixture()
  store.saveBot(makeTestBot({ id: 'reviewer' }))
  const folder = join(base, 'yang-office-import')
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

it('rejects stale bulletin versions and durably revokes the folder grant without touching the issue', async () => {
  const { store, profile } = await fixture()
  const preference = join(profile, 'yang-discovery.json')
  const directory = join(base, '日报')
  await mkdir(directory)
  const path = join(directory, `${beijingDay(Date.now())}.md`)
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
