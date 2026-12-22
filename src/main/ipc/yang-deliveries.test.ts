import { afterEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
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
