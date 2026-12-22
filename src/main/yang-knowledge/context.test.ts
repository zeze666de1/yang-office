import { it, expect } from 'vitest'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBookmarks } from './bookmarks'
import { createGateway } from './gateway'
import { collectContext } from '../../shared/yang-knowledge/context'
import { commitDelta, prepareDelta } from './submit'

const target = { personId: 'one', projectId: 'north' }
const task = { ...target, taskId: 'order' }
const vault = {
  ...target,
  id: 'local',
  kind: 'federated',
  name: 'manual',
  vaultId: 'v',
  project: 'group',
  privacy: 'internal',
  noteIds: ['n1'],
  hubWriter: true
} as const

it('matches a local method only for the authorized version and room, without leaking task text to other sources', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-method-'))
  try {
    const lib = join(root, 'scripts', 'lib')
    await mkdir(lib, { recursive: true })
    const version = `sha256:${'1'.repeat(64)}`
    const rows = [
      {
        ...vault,
        workspaceRoot: root,
        noteIds: ['n1', 'private', 'stale', 'blocked', 'closed', 'wrong'],
        methodVersions: Object.fromEntries(
          ['n1', 'private', 'stale', 'blocked', 'closed', 'wrong'].map((k) => [k, version])
        )
      },
      {
        ...vault,
        id: 'excel',
        workspaceRoot: root,
        vaultId: 'other',
        noteIds: ['excel'],
        methodVersions: { excel: version }
      },
      {
        ...target,
        id: 'online',
        name: 'online',
        kind: 'mcp',
        agent: 'x',
        serverId: 'x',
        workspaceKey: 'key',
        searchTool: 'search',
        readTool: 'fetch'
      }
    ]
    const base = {
      note_id: 'n1',
      vault_id: 'v',
      status: 'active',
      privacy: 'internal',
      title: '演示文稿布局方法',
      type: 'experience_pattern',
      body_text: '保留标题',
      content_hash: version
    }
    const docs = [
      base,
      {
        ...base,
        vault_id: 'other',
        note_id: 'excel',
        title: 'Excel 考核表格规范',
        body_text: '保留原列'
      },
      ...[
        { note_id: 'private', privacy: 'restricted' },
        { note_id: 'blocked', owner_only: true },
        { note_id: 'stale', source_online: false },
        { note_id: 'closed', status: 'historical' },
        { note_id: 'wrong', content_hash: 'changed' },
        { note_id: 'outside' }
      ].map((d) => ({ ...base, ...d, body_text: 'excluded' }))
    ]
    await writeFile(
      join(lib, 'federated-vault-index.mjs'),
      `
    export const readFederatedIndex=async()=>({index:{privacy_default:'internal',documents:${JSON.stringify(docs)}}})
    export const searchDocuments=({documents})=>documents
  `
    )
    let outbound = 0
    const local = createGateway(
      async () => rows,
      () => {
        outbound++
        throw new Error('unexpected outbound request')
      }
    )
    const intent = '@人名 请整理演示文稿布局'
    const draft = await collectContext({ ...task, intent }, local, undefined)
    expect(draft.references.map((h) => h.reference)).toEqual(['n1'])
    expect(draft.text).toContain('保留标题')
    expect(draft.text).not.toContain('excluded')
    expect(
      (
        await collectContext({ ...task, intent, previousText: draft.text }, local, [
          'local',
          'online'
        ])
      ).text
    ).toBe('')
    expect(
      (
        await collectContext(
          { ...task, intent: '改成 Excel 考核表格', previousText: draft.text },
          local,
          undefined
        )
      ).text
    ).toContain('保留原列')
    expect((await collectContext({ ...task, intent }, local, [])).text).toBe('')
    expect((await collectContext({ ...task, intent: '安排排练' }, local, undefined)).text).toBe('')
    expect(
      (await collectContext({ ...task, intent, projectId: 'foreign' }, local, undefined)).text
    ).toBe('')
    expect(outbound).toBe(0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('isolates pinned versions, excludes private and unrelated bookmarks, and survives an offline source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-marks-'))
  try {
    let text = 'synthetic sample'
    let active = true
    const load = async () =>
      active ? ['local', 'offline'].map((id) => ({ ...vault, id, workspaceRoot: root })) : []
    const open = () =>
      createGateway(
        load,
        (s) => ({
          async search() {
            if (s.id === 'offline') {
              throw new Error('offline')
            }
            return [{ title: 'Test', reference: 'n1', summary: 'brief' }]
          },
          async read() {
            return text
          }
        }),
        openBookmarks(root)
      )
    const run = open()
    const sourceId = 'local'
    const hit = await run({ ...target, sourceId, action: 'search', query: 'book' })
    if (hit.action !== 'search') {
      throw new Error('Missing hit')
    }
    const citation = hit.hits[0]!.citation
    const pin = { action: 'bookmark', ...task, sourceId, citation, shared: true }
    expect(await run(pin)).toMatchObject({ reason: 'denied' })
    await run({ ...target, sourceId, action: 'read', citation })
    const beforeCreate = await openBookmarks(root).snapshot(task)
    expect(await run({ ...pin, shared: false })).toEqual({ action: 'saved' })
    await expect(beforeCreate.save()).rejects.toThrow('Conflict')
    const beforeShare = await openBookmarks(root).snapshot(task)
    expect((await collectContext(task, open(), [])).text).toBe('')
    expect(await run(pin)).toEqual({ action: 'saved' })
    await expect(beforeShare.save(beforeShare.items[0])).rejects.toThrow('Conflict')
    expect(await readFile(join(root, 'yang-knowledge-bookmarks.json'), 'utf8')).not.toContain(text)
    expect((await collectContext(task, open(), [])).text).toContain(text)
    for (const change of [{ taskId: 'other' }, { personId: 'two' }, { projectId: 'south' }]) {
      expect((await collectContext({ ...task, ...change }, open(), [])).text).toBe('')
    }
    const retrieved = await collectContext({ ...target, query: 'book' }, open(), [
      'offline',
      'local'
    ])
    expect(retrieved.unavailable).toBe(1)
    expect(retrieved.references).toEqual([{ title: 'Test', reference: 'n1', sourceId: 'local' }])
    text = 'new version'
    expect((await collectContext(task, open(), [])).text).toBe('')
    active = false
    expect((await collectContext(task, open(), [])).references).toEqual([])
    active = true
    const [mark] = (await openBookmarks(root).snapshot(task)).items
    expect(await run({ ...task, sourceId, action: 'unpin', id: mark!.id })).toEqual({
      action: 'saved'
    })
    expect((await openBookmarks(root).snapshot(task)).items).toEqual([])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('binds a selected delta to its vault, allowed IDs and reviewed bytes, then verifies the exact published hash', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-writer-'))
  try {
    const source = { ...vault, workspaceRoot: root, noteIds: ['n1'] }
    const script = join(root, 'scripts')
    await mkdir(join(script, 'lib'), { recursive: true })
    await writeFile(
      join(root, 'knowledge-vault.json'),
      JSON.stringify({
        schema_version: 2,
        bindings: {
          engineering: { vault_id: 'v', access: 'read_write_via_gateway', write_via: 'hub-writer' }
        }
      })
    )
    const path = join(root, 'example.json')
    const data = {
      transaction_id: 'demo',
      target_binding: 'engineering',
      summary: 'Example',
      status: 'written',
      progress: { id: 'n1', privacy: 'internal' },
      stable_facts: [],
      decisions: []
    }
    await writeFile(path, JSON.stringify(data))
    await writeFile(
      join(script, 'hub-writer.mjs'),
      `
    import {readFileSync,writeFileSync} from 'node:fs'
    import {createHash} from 'node:crypto'
    if(process.argv[4]!=='--engineering-delta')process.exit(2)
    const delta_hash='sha256:'+createHash('sha256').update(readFileSync(process.argv[5])).digest('hex')
    const common={transaction_id:process.argv[3],receipt_hash:'demo',delta_hash}
    writeFileSync('receipt.json',JSON.stringify({...common,path_hashes:{a:'version'}}))
    console.log(JSON.stringify({...common,status:'written',inputs:[{delta_hash}],children:[{status:'written',binding:'engineering',vault_id:'v',receipt_path:'receipt.json',receipt_hash:'demo'}]}))
  `
    )
    await writeFile(
      join(script, 'lib', 'federated-vault-index.mjs'),
      `
    export const readFederatedIndex=async()=>({index:{privacy_default:'internal',documents:[{vault_id:'v',project:null,privacy:'internal',note_id:'n1',content_hash:'version',body_text:'Sample'}]}})
    export const searchDocuments=({documents},q)=>documents.filter(d=>d.note_id===q)
  `
    )
    await expect(prepareDelta({ ...source, vaultId: 'foreign' }, path)).rejects.toThrow()
    await expect(prepareDelta({ ...source, noteIds: ['n2'] }, path)).rejects.toThrow()
    const preview = await prepareDelta(source, path)
    await writeFile(path, JSON.stringify({ ...data, summary: 'changed' }))
    expect(await commitDelta(source, preview, async () => {})).toMatchObject({ reason: 'denied' })
    await writeFile(path, JSON.stringify(data))
    expect(await commitDelta(source, preview, async () => {})).toEqual({
      action: 'write',
      receipt: 'demo',
      verified: true
    })
    const indexPath = join(script, 'lib', 'federated-vault-index.mjs')
    const index = await readFile(indexPath, 'utf8')
    await writeFile(indexPath, index.replace("content_hash:'version'", "content_hash:'previous'"))
    expect(await commitDelta(source, preview, async () => {})).toMatchObject({
      action: 'write',
      verified: false
    })
    const writer = join(script, 'hub-writer.mjs')
    await writeFile(
      writer,
      (await readFile(writer, 'utf8')).replace(
        '...common,path_hashes',
        "...common,receipt_hash:'different',path_hashes"
      )
    )
    expect(await commitDelta(source, preview, async () => {})).toMatchObject({
      action: 'error',
      reason: 'unconfirmed'
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
