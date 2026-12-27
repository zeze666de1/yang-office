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
import { handleDelivery as handleRequest } from './yang-deliveries'
import { crewFor } from '../../shared/yang-crew'
import { PATH_OUTSIDE_ALLOWED_DIRECTORIES } from '../../shared/file-access/local-file-access'

async function handleDelivery(...args: Parameters<typeof handleRequest>) {
  const result = await handleRequest(...args)
  if (!Array.isArray(result)) {
    throw new Error('Expected a delivery list')
  }
  return result
}

let base = ''
afterEach(async () => {
  await closeTestStores()
  if (base) {
    await rm(base, { recursive: true, force: true, maxRetries: 3 })
    base = ''
  }
})

it('recognizes only authorized folders, leaving extensionless and late files eligible', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-directory-')))
  const data = join(base, 'user-data')
  const root = nativeChatScratchFolderFor(data, 'author')
  const folder = join(root, '项目.json')
  const file = join(root, 'README')
  const late = join(root, '迟到')
  await mkdir(folder, { recursive: true })
  await mkdir(join(base, 'home'))
  await writeFile(file, 'first')
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : data) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(base, 'profile', 'data.json') })
  const paths = [root, folder, folder, file, late, base, 'relative']
  await expect(handleRequest(store, { action: 'directories', paths })).resolves.toEqual({
    directories: [root, folder]
  })
  const save = (original: string, operation = 'same') =>
    handleDelivery(store, {
      action: 'save',
      source: { room: 'test', person: 'author', author: '作者', operation, original }
    })
  await expect(save(base)).rejects.toThrow(PATH_OUTSIDE_ALLOWED_DIRECTORIES)
  await expect(save(late)).rejects.toThrow()
  await expect(save(file)).resolves.toHaveLength(1)
  await writeFile(late, 'ready')
  await expect(save(late)).resolves.toHaveLength(2)
  await writeFile(file, 'edited')
  await expect(save(file, 'revision')).resolves.toHaveLength(3)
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
  const cite = { ...source, original: saved, operation: 'explain' }
  const repeat = () => handleDelivery(store, { action: 'save', source: cite })
  await Promise.all([repeat(), repeat()])
  const mention = await repeat()
  expect(mention.map((r) => r.id)).toEqual([second.id, first.id])
  expect(mention[1]!.relays).toEqual([
    { operation: 'explain', person: 'review', author: '质审', original: saved }
  ])
  expect(crewFor(mention, 'review').retained).toBe(2)
  const relay = { ...cite, person: 'other', operation: 'handoff' }
  const relayed = await handleDelivery(store, { action: 'save', source: relay, userSelected: true })
  expect(relayed[1]!.relays).toHaveLength(2)
  expect(crewFor(relayed, 'other').retained).toBe(0)
  await expect(
    handleDelivery(store, { action: 'save', source: { ...cite, room: 'different' } })
  ).rejects.toThrow('当前话题')
  const foreign = createSqliteTestStore(Store, { dataFile: join(base, 'other', 'data.json') })
  await expect(
    handleDelivery(foreign, { action: 'save', source: cite, userSelected: true })
  ).rejects.toThrow('当前话题')
  const separate = join(base, source.room, first.filename)
  await mkdir(join(base, source.room))
  await writeFile(separate, '演练 7 分钟')
  const newWork = await handleDelivery(store, {
    action: 'save',
    source: { ...source, original: separate, operation: 'new' },
    userSelected: true
  })
  expect(newWork).toHaveLength(3)
  expect(newWork[0]!.sha256).toBe(first.sha256)
  expect(newWork[0]!.id).not.toBe(first.id)
  await expect(handleDelivery(store, { ...request, room: 'another-lesson' })).rejects.toThrow(
    '当前话题'
  )
  await expect(handleDelivery(store, { action: 'save', source })).resolves.toHaveLength(3)
  await writeFile(saved, '演练 9 分钟')
  await expect(
    handleDelivery(store, { action: 'save', source: { ...cite, operation: 'later' } })
  ).rejects.toThrow('变化')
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

it('attributes later work only to two live adoptions in this profile, even across edits and reopening', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-crew-')))
  const profile = join(base, 'profile')
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : profile) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const open = (folder: string) =>
    createSqliteTestStore(Store, { dataFile: join(folder, 'data.json') })
  let store = open(profile)
  async function deliver(person: string, room: string, operation: string) {
    const original = join(base, `${operation}.md`)
    await writeFile(original, operation)
    const source = { person, room, operation, original, author: '同名员工' }
    const [row] = await handleDelivery(store, { action: 'save', source, userSelected: true })
    return row!
  }
  const adopt = (id: string, value = true) => handleDelivery(store, { action: 'adopt', id, value })
  const source = await deliver('a', 'design', 'first')
  const [first] = await adopt(source.id)
  const target = await deliver('b', 'review', 'second')
  const link = {
    action: 'reuse',
    sourceId: source.id,
    sourceAdopted: first!.adopted,
    id: target.id,
    targetAdopted: first!.adopted,
    previous: null,
    change: '复用对照顺序，补查朝向'
  }
  await expect(handleDelivery(store, link)).rejects.toThrow()
  const [second] = await adopt(target.id)
  link.targetAdopted = second!.adopted
  await expect(handleDelivery(store, { ...link, change: '  ' })).rejects.toThrow()
  await expect(handleDelivery(store, { ...link, id: source.id })).rejects.toThrow()
  const rows = await handleDelivery(store, link)
  const receipt = rows[0]!.reuse![0]!
  expect(crewFor(rows, 'a').taught[0]).toMatchObject({
    source: { id: source.id, person: 'a' },
    target: { id: target.id, person: 'b' }
  })
  expect(crewFor(rows, 'b').learned).toHaveLength(1)
  expect(crewFor(rows, 'b').adopted).toHaveLength(1)
  expect(JSON.stringify(crewFor(rows, 'a'))).not.toContain(link.change)
  await expect(handleDelivery(store, link)).rejects.toThrow()
  const revised = { ...link, previous: receipt.id, change: '改用左右对照' }
  const edited = await handleDelivery(store, revised)
  expect(crewFor(edited, 'a').taught).toHaveLength(1)
  await expect(handleDelivery(store, { ...revised, change: null })).rejects.toThrow()
  await closeTestStores()
  const other = open(join(base, 'other'))
  expect(await handleDelivery(other, { action: 'list' })).toEqual([])
  await expect(handleDelivery(other, link)).rejects.toThrow()
  store = open(profile)
  const restored = await handleDelivery(store, { action: 'list' })
  expect(restored[0]!.reuse![0]!.change).toBe(revised.change)
  const removed = await handleDelivery(store, {
    ...link,
    previous: restored[0]!.reuse![0]!.id,
    change: null
  })
  expect(crewFor(removed, 'a').taught).toEqual([])
  expect(crewFor(removed, 'a').history.map((r) => r.status)).toEqual(['withdrawn', 'withdrawn'])
  expect(crewFor(removed, 'a').adopted).toHaveLength(1)
  await handleDelivery(store, link)
  const later = await deliver('a', 'third', 'third')
  const [again] = await adopt(later.id)
  const repeated = await handleDelivery(store, {
    ...link,
    id: later.id,
    targetAdopted: again!.adopted
  })
  expect(crewFor(repeated, 'a').repeated).toHaveLength(1)
  const revoked = await adopt(source.id, false)
  expect(crewFor(revoked, 'a').repeated).toEqual([])
  expect(crewFor(revoked, 'b').learned).toEqual([])
  expect(crewFor(await adopt(source.id), 'b').learned).toEqual([])
  expect(
    await readFile(join(profile, 'office-deliveries', source.id, source.filename), 'utf8')
  ).toBe('first')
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

it('distinguishes a forwarded copy from new work and detects same-size cabinet changes', async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'yang-retained-')))
  const profile = join(base, 'profile')
  await mkdir(join(base, 'home'))
  installFakeAppEnvironment({ getPath: (name) => (name === 'home' ? join(base, 'home') : profile) })
  initOrcaProfilePaths()
  invalidateAuthorizedRootsCache()
  const store = createSqliteTestStore(Store, { dataFile: join(profile, 'data.json') })
  const send = (action: unknown) => handleDelivery(store, action)
  const original = join(base, '工位.md')
  const keep = async (person: string, room: string, body: string) => {
    await writeFile(original, body)
    const source = { person, room, operation: room, original, author: '设计' }
    const [item] = await send({ action: 'save', source, userSelected: true })
    const rows = await send({ action: 'adopt', id: item!.id, value: true })
    return rows.find((r) => r.id === item!.id)!
  }
  const from = await keep('a', 'design', '向东')
  const copy = await keep('b', 'relay', '向东')
  const link = {
    action: 'reuse',
    sourceId: from.id,
    sourceAdopted: from.adopted,
    id: copy.id,
    targetAdopted: copy.adopted,
    previous: null,
    change: '按原版布置'
  }
  const copies = await send(link)
  expect(crewFor(copies, 'a').taught).toEqual([])
  expect(crewFor(copies, 'b').history).toMatchObject([{ status: 'copy' }])
  const work = await keep('b', 'second', '向西')
  const method = { ...link, id: work.id, targetAdopted: work.adopted, change: '复用测量步骤' }
  const linked = await send(method)
  expect(crewFor(linked, 'b').learned).toHaveLength(1)
  const path = join(profile, 'office-deliveries', from.id, from.filename)
  await writeFile(path, '向南')
  await expect(send({ action: 'preview', id: from.id, textInRoom: from.room })).rejects.toThrow(
    '变化'
  )
  await expect(send({ action: 'reference', id: from.id, room: from.room })).rejects.toThrow('变化')
  const stale = await send({ action: 'list' })
  expect(crewFor(stale, 'b').learned).toEqual([])
  expect(crewFor(stale, 'a').history.every((r) => r.status === 'unverified')).toBe(true)
  const previous = linked.find((r) => r.id === work.id)!.reuse![0]!.id
  await expect(send({ ...method, previous, change: '仍可用' })).rejects.toThrow('变化')
  await send({ ...method, previous, change: null })
  await writeFile(path, '向东')
  expect(crewFor(await send({ action: 'list' }), 'a').taught).toEqual([])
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
      "INSERT INTO delivery VALUES (?, 'lesson', 'first', 'bot', '质审', 'demo', '稿.md', 7, 123, 456)"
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
  ).resolves.toMatchObject([
    { id, adopted: 456, recorded: 123, useNote: '培训', integrity: 'legacy' }
  ])
  await expect(handleDelivery(store, { action: 'adopt', id, value: true })).rejects.toThrow(
    '旧留版'
  )
  await mkdir(join(root, id))
  const path = join(root, id, '稿.md')
  await writeFile(path, '旧档!')
  const preview = { action: 'preview', id, textInRoom: 'lesson' }
  const [old] = await handleDelivery(store, preview)
  expect(old).toMatchObject({ previewText: '旧档!', integrity: 'legacy', sha256: null })
  await expect(handleDelivery(store, { ...preview, textInRoom: 'elsewhere' })).rejects.toThrow()
  const review = { action: 'reviewLegacy', id, room: 'lesson' }
  const [check] = await handleDelivery(store, review)
  expect(check!.reviewDigest).toBe(old!.reviewDigest)
  const retain = { ...review, action: 'retainLegacy', digest: old!.reviewDigest }
  await expect(handleDelivery(store, { ...review, room: 'elsewhere' })).rejects.toThrow()
  await expect(handleDelivery(store, { ...retain, room: 'elsewhere' })).rejects.toThrow()
  await expect(handleDelivery(store, { ...review, action: 'reference' })).rejects.toThrow('旧留版')
  await writeFile(path, '替换!')
  await expect(handleDelivery(store, retain)).rejects.toThrow('变化')
  await writeFile(path, '旧档!')
  const rows = await handleDelivery(store, retain)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ sha256: old!.reviewDigest, adopted: null, useNote: null })
  expect(rows[1]).toMatchObject({ id, integrity: 'legacy', adopted: 456, useNote: '培训' })
  expect(await handleDelivery(store, retain)).toEqual(rows)
  await writeFile(path, '另改!')
  await expect(handleDelivery(store, { ...preview, id: rows[0]!.id })).resolves.toMatchObject([
    { previewText: '旧档!', integrity: 'verified' }
  ])
  expect(await readFile(path, 'utf8')).toBe('另改!')
})
