import { it, expect, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import {
  mkdirSync,
  renameSync,
  mkdtempSync,
  existsSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync
} from 'node:fs'
import { join, relative, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const { main } = require('./profile.cjs')
const { writeRooms, writeState } = require('./native-profile.cjs')
const { editionFiles } = require('./profile-edition.cjs')
const {
  normalizeRuntimePathForComparison: key
} = require('../../../src/shared/file-access/cross-platform-path.ts')
const { digest, inventory, writeJSON, readJSON } = require('./profile-files.cjs')
const { deliveryQuery } = require('../../../src/main/ipc/yang-delivery-worker.ts')
const cabinet = (root) => join(root, 'profiles', 'local-default', 'office-deliveries')
const id = 'eac853d2-5b4a-44cb-b86c-a7b42f0f3061'
const roots = []
afterEach(() => {
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function sample({ images, mode, invalid } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'yang-edition-'))
  roots.push(base)
  const source = join(base, 'offline')
  const target = join(base, 'new')
  const work = join(base, 'project')
  const homes = join(source, 'bots')
  const filename = 'card.md'
  const docs = images ? join(work, 'guides') : work
  const original = join(docs, filename)
  const directory = join(base, 'directory.json')
  const asset = join(docs, 'fig', 'one image.png')
  mkdirSync(join(docs, 'fig'), { recursive: true })
  writeFileSync(
    asset,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    )
  )
  writeFileSync(join(work, 'other.png'), 'other')
  writeFileSync(
    original,
    '[first](./fig/one%20image.png) ![same](fig/one%20image.png) `[example](other.png)`'
  )

  const other = join(docs, 'another', 'one image.png')
  if (images) {
    mkdirSync(join(docs, 'another'))
    writeFileSync(
      other,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWPYbTD3PwAFugKI7gP0PQAAAABJRU5ErkJggg==',
        'base64'
      )
    )
    writeFileSync(original, `${readFileSync(original, 'utf8')} ![two](another/one%20image.png)`)
  }
  function reply(i) {
    const link = (file) => `[file](${pathToFileURL(file).href})`
    const card = mode === 'wrong-folder' ? join(work, filename) : original
    let text = mode === 'missing' && i ? '' : link(card)
    if (mode === 'ambiguous' && i) {
      text += ` ${link(join(base, 'old', 'guides', filename))}`
    }
    if (!images || (mode === 'reader-only' && !i)) {
      return text
    }
    return `${text} ${link(i ? other : asset)} ${link(join(work, 'other.png'))}`
  }
  const bots = ['author', 'reader'].map((person) => ({
    id: person,
    name: 'Staff',
    folder: person,
    folderWorkspaceId: person,
    hostId: 'local',
    agent: 'codex',
    avatar: null,
    createdAt: 1,
    updatedAt: 1,
    launch: { options: {} }
  }))
  for (const bot of bots) {
    const home = join(homes, bot.folder)
    mkdirSync(home, { recursive: true })
    writeJSON(join(home, 'bot.json'), bot)
    writeFileSync(join(home, 'SOUL.md'), 'Staff')
  }
  const group = {
    id: 'project',
    name: 'Project',
    hostId: 'local',
    folder: 'team',
    folderWorkspaceId: 'team',
    revision: 1,
    createdAt: 1,
    members: bots.map((b) => ({ botId: b.id, sessionId: `seat-${b.id}` })),
    replyMode: { kind: 'mentions' }
  }
  mkdirSync(join(homes, group.folder))
  writeState(source, {
    bots,
    projectGroups: [{ id: 'p', name: 'Test', parentPath: homes }],
    folderWorkspaces: [...bots, group].map((o) => ({
      id: o.folderWorkspaceId,
      projectGroupId: 'p',
      folderPath: join(homes, o.folder)
    })),
    repos: [{ id: 'local', kind: 'folder', path: work, displayName: 'Project' }]
  })
  writeRooms(source, {
    groups: [group],
    sidebars: [],
    messages: group.members.map((member, i) => ({
      id: `post-${i}`,
      sequence: i + 1,
      groupId: group.id,
      author: { kind: 'owner' },
      text: 'Read',
      createdAt: i + 1,
      turns: [
        {
          ...member,
          botName: 'Staff',
          agent: 'codex',
          avatar: null,
          operationId: `op-${i}`,
          outcome: 'success',
          reply: reply(i),
          ...(invalid === member.botId ? { revoked: true } : {})
        }
      ]
    }))
  })
  writeJSON(directory, {
    version: 1,
    departments: [],
    cards: [],
    projects: [
      {
        groupId: group.id,
        projectId: 'repo:local',
        leadId: null,
        brief: '',
        due: '',
        acceptance: '',
        handover: '',
        archivedAt: null
      }
    ]
  })
  const folder = cabinet(source)
  mkdirSync(join(folder, id), { recursive: true })
  const bytes = readFileSync(original)
  writeFileSync(join(folder, id, filename), bytes)
  const row = {
    id,
    room: group.id,
    person: bots[0].id,
    author: 'Staff',
    operation: 'op-0',
    original,
    filename,
    bytes: bytes.length,
    sha256: digest(original)
  }
  await deliveryQuery(folder, { action: 'record', row, same: false })
  await deliveryQuery(folder, {
    action: 'mention',
    id,
    sha256: row.sha256,
    source: {
      ...row,
      person: bots[1].id,
      operation: 'op-1',
      room: invalid === 'room' ? 'elsewhere' : row.room
    }
  })
  const second = '146820b8-9504-4b96-b9e0-162075a17b81'
  mkdirSync(join(folder, second))
  writeFileSync(join(folder, second, filename), bytes)
  await deliveryQuery(folder, {
    action: 'record',
    row: { ...row, id: second, original: join(work, 'other', filename) },
    same: false
  })
  const args = [
    'migrate',
    '--source',
    source,
    '--target',
    target,
    '--edition',
    id,
    '--work-root',
    work
  ]
  return { source, target, work, asset, other, original, folder, row, args, base, directory }
}

it('keeps the original turn and same-edition relay, copies only referenced images and verifies them after relocation', async () => {
  const { source, target, asset, folder, row, args } = await sample()
  const old = await deliveryQuery(folder, { action: 'list' })
  const before = inventory(source)
  expect(old.deliveries).toHaveLength(2)
  const selected = old.deliveries.find((d) => d.id === id)
  expect(await main(args)).toMatchObject({
    verified: true,
    operations: 2,
    edition: { id, relays: 1, images: 1 }
  })
  const dest = join(target, 'project-roots', 'local')
  expect(readdirSync(dest).sort()).toEqual(['card.md', 'fig'])
  expect(digest(join(dest, 'fig', 'one image.png'))).toBe(digest(asset))
  expect(digest(join(dest, 'card.md'))).toBe(row.sha256)
  expect(digest(join(cabinet(target), id, 'card.md'))).toBe(row.sha256)
  const now = await deliveryQuery(cabinet(target), { action: 'list' })
  expect(now).toEqual({ ...old, deliveries: [{ ...selected, original: join(dest, 'card.md') }] })
  expect(readdirSync(cabinet(target)).sort()).toEqual([id, 'versions.sqlite'])
  expect(inventory(source)).toEqual(before)
  const verify = () => main(['verify', '--target', target])
  expect(await verify()).toMatchObject({ verified: true })
  writeFileSync(join(dest, 'fig', 'one image.png'), 'changed')
  await expect(verify()).rejects.toThrow('delivery files changed')
})

it('never publishes a partial cabinet when an image escapes the chosen folder', async () => {
  const { original, target, args } = await sample()
  writeFileSync(original, '![outside](../unselected.png)')
  await expect(main(args)).rejects.toThrow('missing or unsafe selected file')
  expect(existsSync(target)).toBe(false)
})

const migrated = (target) => join(target, 'project-roots', 'local')
const receiptAt = (target) => join(target, 'yang-office-import', 'receipt.json')
const again = (from, to) =>
  main([
    'migrate',
    '--source',
    from,
    '--target',
    to,
    '--edition',
    id,
    '--work-root',
    migrated(from),
    '--directory',
    join(from, 'yang-office-import', 'directory.json')
  ])

it('keeps explicitly linked same-name images on their own turns through two imports', async () => {
  const { source, target, base, args, directory, work, asset, other } = await sample({
    images: true
  })
  const before = inventory(source)
  const { edition } = await main([...args, '--directory', directory])
  const expected = [asset, other].map((file, i) => ({
    room: 'project',
    person: i ? 'reader' : 'author',
    operation: `op-${i}`,
    sourceSha256: createHash('sha256').update(key(file)).digest('hex'),
    relative: relative(work, file).split(sep).join('/'),
    sha256: digest(file)
  }))
  expect(edition.images).toBe(2)
  expect(expected[0].sha256).not.toBe(expected[1].sha256)
  expect(edition.imageSources).toEqual(expected)
  expect(inventory(source)).toEqual(before)
  const first = inventory(target)
  const last = join(base, 'second')
  renameSync(work, join(base, 'detached'))
  expect((await again(target, last)).edition).toEqual(edition)
  expect(inventory(target)).toEqual(first)
  expect((await main(['verify', '--target', last])).edition).toEqual(edition)
  for (const item of expected) {
    expect(digest(join(migrated(last), item.relative))).toBe(item.sha256)
  }
  expect(existsSync(join(migrated(last), 'other.png'))).toBe(false)
  const receipt = readJSON(receiptAt(last))
  receipt.summary.edition.imageSources[0].person = 'reader'
  writeFileSync(receiptAt(last), JSON.stringify(receipt))
  await expect(main(['verify', '--target', last])).rejects.toThrow('delivery files changed')
})

it('only recovers legacy links when author and relay corroborate the same full document path', async () => {
  for (const mode of ['both', 'reader-only', 'missing', 'ambiguous', 'wrong-folder']) {
    const { target, base, args, directory } = await sample({ images: true, mode })
    await main([...args, '--directory', directory])
    const receipt = readJSON(receiptAt(target))
    const edition = receipt.summary.edition
    delete edition.imageSources
    receipt.editionSha256 = createHash('sha256')
      .update(JSON.stringify(editionFiles(target, edition)))
      .digest('hex')
    writeFileSync(receiptAt(target), JSON.stringify(receipt))
    expect((await main(['verify', '--target', target])).verified).toBe(true)
    const next = await again(target, join(base, 'next'))
    const expected = { both: ['author', 'reader'], 'reader-only': ['reader'] }
    expect(
      next.edition.imageSources.map((x) => x.person),
      mode
    ).toEqual(expected[mode] ?? [])
  }
})

it('does not attach a changed picture to a previous reply or a changed draft to a seal', async () => {
  const { target, base, args, directory, other, work, original } = await sample({ images: true })
  await main([...args, '--directory', directory])
  writeFileSync(join(migrated(target), relative(work, other)), 'new content')
  const next = await again(target, join(base, 'next'))
  expect(next.edition.imageSources.map((x) => x.person)).toEqual(['author'])
  writeFileSync(original, `${readFileSync(original, 'utf8')}\nupdated`)
  const fresh = args.map((arg) => (arg === target ? join(base, 'fresh') : arg))
  expect((await main([...fresh, '--directory', directory])).edition.imageSources).toBeUndefined()
})

it.each(['author', 'reader'])('rejects a revoked or unrelated source %s', async (invalid) => {
  const { target, args, directory } = await sample({ images: true, invalid })
  await expect(main([...args, '--directory', directory])).rejects.toThrow(
    /delivery does not match|different relay target/
  )
  expect(existsSync(target)).toBe(false)
})

it('never attributes the reader of another room to this edition', async () => {
  const { args, directory } = await sample({ images: true, invalid: 'room' })
  const { edition } = await main([...args, '--directory', directory])
  expect(edition.relays).toBe(0)
  expect(edition.imageSources.map((x) => x.person)).toEqual(['author'])
})
