import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { expect, it } from 'vitest'
import Database from '../sqlite/sync-database'
import type { Store } from '../persistence/loading-store/store'
import { createGateway } from './gateway'
import { createRegistry } from './registry'
import { policySchema } from './policy'
import { federated } from './federation'
import { connect } from './sources'

const hash = `sha256:${'a'.repeat(64)}`
const grant = {
  kind: 'federated' as const,
  personId: '*',
  projectId: '*',
  id: 'guide',
  localMethods: true,
  name: 'Guide',
  vaultId: 'sample',
  project: 'x',
  noteIds: ['one'],
  methodVersions: { one: hash },
  privacy: 'internal' as const
}
it('resolves exact read-only methods against live local members and preserves opt-outs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'inherit-'))
  const db = new Database(join(root, 'orchestration.db'))
  try {
    const template = { ...grant, workspaceRoot: root }
    for (const change of [
      { methodVersions: undefined },
      { hubWriter: true },
      { noteIds: ['two'] },
      { localMethods: undefined },
      { projectId: 'room' }
    ]) {
      expect(policySchema.safeParse([{ ...template, ...change }]).success).toBe(false)
    }
    const store = {
      getProfileStorageDirectory: () => join(root, 'profiles', 'local-default'),
      getBots: () => ['a', 'b'].map((id) => ({ id, hostId: 'local' }))
    } as unknown as Store
    const scope = { personId: 'a', projectId: 'room' }
    const registry = createRegistry(root, store)
    const call = createGateway(registry.load, connect)
    const list = { ...scope, action: 'list' }
    db.exec('CREATE TABLE bot_groups (id TEXT PRIMARY KEY,record TEXT NOT NULL)')
    const roster = (id: string, remote = false) => {
      const room = {
        id: 'room',
        name: 'One',
        revision: 1,
        hostId: 'local',
        folder: 'room',
        folderWorkspaceId: 'one',
        createdAt: 1,
        replyMode: { kind: 'all' },
        members: [{ botId: id, sessionId: 'a1' }],
        remoteMembers: remote
          ? [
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
          : []
      }
      db.prepare('INSERT OR REPLACE INTO bot_groups VALUES (?,?)').run('room', JSON.stringify(room))
    }
    const empty = { action: 'list', sources: [] }
    expect(await call(list)).toEqual(empty)
    const extra = {
      ...scope,
      projectId: 'another',
      id: 'network',
      name: 'External',
      kind: 'mcp',
      agent: 'codex',
      workspaceKey: 'work',
      serverId: 's',
      searchTool: 'search',
      readTool: 'fetch'
    }
    await writeFile(join(root, 'yang-knowledge.json'), JSON.stringify([template, extra]))
    expect(await call(list)).toEqual(empty)
    roster('a')
    const one = {
      sources: [{ id: 'guide', intentDefault: true, writable: false, hubWriter: false }]
    }
    expect(await call(list)).toMatchObject(one)
    expect(await call(list, scope)).toEqual(empty)
    await registry.manage({ ...scope, action: 'remove', sourceId: 'guide' })
    expect(await call(list)).toEqual(empty)
    roster('b')
    expect(await call({ ...list, personId: 'b' })).toMatchObject(one)
    roster('a')
    expect(await call(list)).toEqual(empty)
    await registry.manage({ ...scope, action: 'restore', sourceId: 'guide' })
    expect(await call(list)).toMatchObject(one)
    roster('a', true)
    expect(await call(list)).toEqual(empty)
    roster('b')
    expect(await call(list)).toEqual(empty)
  } finally {
    db.close()
    await rm(root, { recursive: true, force: true })
  }
})

it('reuses a verified narrow publication until an index or view pointer changes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'publication-'))
  try {
    const lib = join(root, 'scripts', 'lib')
    const folder = join(root, 'generations', 'g')
    await mkdir(lib, { recursive: true })
    await mkdir(folder, { recursive: true })
    const target = join(folder, 'index.json')
    const reads = join(root, 'reads')
    await writeFile(join(root, 'current.json'), '1')
    await writeFile(reads, '')
    const doc = {
      vault_id: 'sample',
      note_id: 'one',
      title: 'Guideline',
      type: 'method',
      status: 'active',
      body_text: 'approved',
      summary: 'sample',
      privacy: 'internal',
      content_hash: hash,
      source_online: true
    }
    await writeFile(target, JSON.stringify(doc))
    await writeFile(
      join(lib, 'federated-vault-index.mjs'),
      `
   import fs from 'node:fs'
   export const loadFederatedConfig=async()=>({config:{runtime_dir:'.',vaults:[]},configHash:'1',registryHash:'one'})
   export async function readFederatedIndex({workspaceRoot}){
     const target=${JSON.stringify(target)}
     fs.appendFileSync(${JSON.stringify(reads)},'x')
     return {target,runtimeDir:workspaceRoot,generation_id:'g',index:{privacy_default:'internal',documents:[JSON.parse(fs.readFileSync(target,'utf8'))]}}
   }
   export const searchDocuments=({documents})=>documents
  `
    )
    const port = federated({ ...grant, workspaceRoot: root }, async () => {})
    const hit = (await port.search('guide'))[0]!
    expect(await port.read(hit)).toBe('approved')
    expect(await readFile(reads, 'utf8')).toBe('x')
    await writeFile(join(root, 'view-current.json'), 'updated')
    expect(await port.read(hit)).toBe('approved')
    expect(await readFile(reads, 'utf8')).toBe('xx')
    await writeFile(target, JSON.stringify({ ...doc, content_hash: 'revoked' }))
    await expect(port.read(hit)).rejects.toThrow()
    expect(await readFile(reads, 'utf8')).toBe('xxx')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
