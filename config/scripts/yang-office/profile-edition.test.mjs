import { it, expect, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import {
  mkdirSync,
  mkdtempSync,
  existsSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const { main } = require('./profile.cjs')
const { writeRooms, writeState } = require('./native-profile.cjs')
const { digest, inventory, writeJSON } = require('./profile-files.cjs')
const { deliveryQuery } = require('../../../src/main/ipc/yang-delivery-worker.ts')
const cabinet = (root) => join(root, 'profiles', 'local-default', 'office-deliveries')
const id = 'eac853d2-5b4a-44cb-b86c-a7b42f0f3061'
const roots = []
afterEach(() => {
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function sample() {
  const base = mkdtempSync(join(tmpdir(), 'yang-edition-'))
  roots.push(base)
  const source = join(base, 'offline')
  const target = join(base, 'new')
  const work = join(base, 'project')
  const homes = join(source, 'bots')
  const filename = 'card.md'
  const original = join(work, filename)
  const directory = join(base, 'directory.json')
  const asset = join(work, 'fig', 'one image.png')
  mkdirSync(join(work, 'fig'), { recursive: true })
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
          reply: `[card](${pathToFileURL(original).href})`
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
    source: { ...row, person: bots[1].id, operation: 'op-1' }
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
  return { source, target, work, asset, original, folder, row, args, base, directory }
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
