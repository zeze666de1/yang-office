import { afterEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { Store } from '../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../persistence/persistence-test-harness'
import { initOrcaProfilePaths } from '../orca-profiles/profile-storage-paths'
import { invalidateAuthorizedRootsCache } from './worktrees/removal/registered-worktree-roots-cache'
import { nativeChatScratchFolderFor } from '../native-chat/conversation-files/native-chat-scratch-folder'
import { formatNativeChatFileReference } from '../../shared/native-chat/input/composer/agent-image-paste'
import { handleDelivery } from './yang-deliveries'
import { PATH_OUTSIDE_ALLOWED_DIRECTORIES } from '../../shared/file-access/local-file-access'

let base = ''
afterEach(async () => {
  await closeTestStores()
  if (base) {
    await rm(base, { recursive: true, force: true, maxRetries: 3 })
    base = ''
  }
})

it('retains both editions returned from a native chat folder and hands off the requested copy', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-resubmit-')))
  const data = join(base, 'user-data')
  const root = nativeChatScratchFolderFor(data, 'reviewer')
  await mkdir(root, { recursive: true })
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : data) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(base, 'profile', 'data.json') })
  const original = join(root, '讲师稿 复核.md')
  const source = { room: 'lesson', operation: 'first', person: 'review', author: '质审', original }
  await writeFile(original, '演练 7 分钟')
  const [first] = await handleDelivery(store, { action: 'save', source })
  await writeFile(original, '演练 8 分钟')
  const [second] = await handleDelivery(store, {
    action: 'save',
    source: { ...source, operation: 'revised' }
  })
  expect(first.id).not.toEqual(second.id)
  const request = { action: 'reference', room: source.room, id: first.id }
  const [copy] = await handleDelivery(store, request)
  const saved = join(
    store.getProfileStorageDirectory(),
    'office-deliveries',
    first.id,
    first.filename
  )
  expect(copy.fileReference).toBe(formatNativeChatFileReference(saved))
  expect(await readFile(saved, 'utf8')).toBe('演练 7 分钟')
  await expect(handleDelivery(store, { ...request, room: 'another-lesson' })).rejects.toThrow(
    '当前话题'
  )
  await expect(handleDelivery(store, { action: 'save', source })).resolves.toHaveLength(2)
})

it('collects the single file chosen from the room without enrolling its parent or picking another file', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-outside-')))
  const profile = join(base, 'profile')
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : profile) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  const original = join(base, '门牌样本.svg')
  const source = {
    room: 'works',
    operation: 'sample',
    person: 'engineer',
    author: '工务',
    original
  }
  await writeFile(original, '<svg/>')
  const sibling = join(base, '另一份样本.svg')
  await writeFile(sibling, 'other')
  const save = { action: 'save', source }
  await expect(handleDelivery(store, save)).rejects.toThrow(PATH_OUTSIDE_ALLOWED_DIRECTORIES)
  const [saved] = await handleDelivery(store, { ...save, userSelected: true })
  expect(saved.filename).toBe('门牌样本.svg')
  expect(saved.adopted).toBeNull()
  await expect(handleDelivery(store, save)).resolves.toEqual([saved])
  await expect(
    handleDelivery(store, { ...save, source: { ...source, original: sibling } })
  ).rejects.toThrow(PATH_OUTSIDE_ALLOWED_DIRECTORIES)
  await expect(
    handleDelivery(store, { ...save, source: { ...source, original: base }, userSelected: true })
  ).rejects.toThrow()
  await expect(handleDelivery(store, { action: 'list' })).resolves.toEqual([saved])
})

it('credits one edition when a colleague forwards it, but retains same-size revisions and separate topics', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-forward-')))
  const profile = join(base, 'profile')
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : profile) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  const original = join(base, '门牌.md')
  await writeFile(original, '初稿 V1')
  const source = {
    room: 'works',
    operation: 'submit',
    person: 'engineer',
    author: '工务',
    original
  }
  const save = (row: typeof source) =>
    handleDelivery(store, { action: 'save', source: row, userSelected: true })
  const [saved] = await save(source)
  await handleDelivery(store, { action: 'adopt', id: saved.id, value: true })
  const ref = { person: 'manager', author: '总经理', operation: 'forward' }
  const forward = { ...source, ...ref }
  const same = await save(forward)
  expect(same).toHaveLength(1)
  expect(same[0]).toMatchObject({
    ...source,
    id: saved.id,
    adopted: expect.any(Number),
    relays: [ref]
  })
  await writeFile(original, '改稿 V2')
  await expect(save(forward)).resolves.toEqual(same)
  const revised = await save({ ...source, operation: 'revision' })
  expect(revised).toHaveLength(2)
  expect(revised[0].id).not.toBe(saved.id)
  expect(revised[0].adopted).toBeNull()
  const other = await save({ ...source, room: 'other' })
  expect(other).toHaveLength(3)
  expect(other[0].room).toBe('other')
  expect(other[0].relays).toBeUndefined()
})

it('keeps one immutable copy and every distinct receipt across concurrent saves and stale edits', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-versions-')))
  const profile = join(base, 'profile')
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : profile) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  const original = join(base, '同稿.md')
  await writeFile(original, '同版内容')
  const save = (operation: string) =>
    handleDelivery(store, {
      action: 'save',
      userSelected: true,
      source: { room: 'lesson', original, operation, person: operation, author: operation }
    })
  await Promise.all(['first', 'second', 'third', 'second'].map(save))
  const versions = await handleDelivery(store, { action: 'list' })
  expect(versions).toHaveLength(1)
  const [version] = versions
  const { id, operation, relays } = version
  expect([operation, ...(relays ?? []).map((item) => item.operation)].sort()).toEqual([
    'first',
    'second',
    'third'
  ])
  const files = await readdir(join(profile, 'office-deliveries'), { withFileTypes: true })
  expect(files.filter((file) => file.isDirectory()).map((file) => file.name)).toEqual([id])
  const [adopted] = await handleDelivery(store, { action: 'adopt', id, value: true })
  const edit = { action: 'useNote', id, previous: null, adopted: adopted.adopted }
  const edits = await Promise.allSettled(
    ['培训', '归档'].map((value) => handleDelivery(store, { ...edit, value }))
  )
  expect(edits.filter((entry) => entry.status === 'fulfilled')).toHaveLength(1)
  await handleDelivery(store, { action: 'adopt', id, value: false })
  await expect(handleDelivery(store, { ...edit, value: '迟到的修改' })).rejects.toThrow('已变化')
  await expect(
    handleDelivery(store, { action: 'preview', id, textInRoom: 'lesson' })
  ).resolves.toMatchObject([{ previewText: '同版内容', adopted: null, useNote: null }])
})

it('migrates a pre-useNote delivery cabinet without resetting the adopted edition', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-migrate-')))
  const profile = join(base, 'profile')
  const root = join(profile, 'office-deliveries')
  await mkdir(root, { recursive: true })
  installFakeAppEnvironment({ getPath: () => profile })
  initOrcaProfilePaths()
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  const id = '4ddebe2a-4000-4e82-beda-99877feb9fff'
  const db = new DatabaseSync(join(root, 'versions.sqlite'))
  try {
    db.exec(`CREATE TABLE delivery (id TEXT PRIMARY KEY,room TEXT,operation TEXT,person TEXT,
      author TEXT,original TEXT,filename TEXT,bytes INTEGER,recorded INTEGER,adopted INTEGER,
      UNIQUE(room,operation,original))`)
    db.prepare(
      "INSERT INTO delivery VALUES (?, 'lesson', 'first', 'bot', '质审', 'demo', '稿.md', 5, 123, 456)"
    ).run(id)
  } finally {
    db.close()
  }
  await expect(
    handleDelivery(store, {
      action: 'useNote',
      id,
      adopted: 456,
      previous: null,
      value: '培训'
    })
  ).resolves.toMatchObject([{ id, adopted: 456, recorded: 123, useNote: '培训' }])
})
