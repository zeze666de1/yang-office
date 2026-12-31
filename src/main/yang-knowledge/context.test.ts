import { it, expect } from 'vitest'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBookmarks } from './bookmarks'
import { createGateway } from './gateway'
import { federated } from './federation'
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
    const noteIds = ['n1', 'private', 'stale', 'blocked', 'closed', 'wrong']
    const methodVersions = Object.fromEntries(noteIds.map((k) => [k, version]))
    const rows = [
      { ...vault, id: 'ordinary', workspaceRoot: root },
      {
        ...vault,
        workspaceRoot: root,
        noteIds,
        methodVersions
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
        ...vault,
        id: 'offline',
        workspaceRoot: join(root, 'offline'),
        noteIds: ['n1'],
        methodVersions: { n1: version }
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
      body_text: `${'保留标题。'.repeat(72)}结束前复查标题是否遮挡日期。`,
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
    expect(draft.unavailable).toBe(1)
    expect(draft.references.map((h) => h.reference)).toEqual(['n1'])
    expect(draft.text).toContain(base.body_text)
    expect(draft.text).not.toContain('excluded')
    const ordinary = await collectContext({ ...task, intent }, local, ['ordinary'])
    expect(JSON.parse(ordinary.text.split('\n')[1]!).excerpt).toBe(base.body_text.slice(0, 300))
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
    // The same source can be re-authorized for a new revision while drafting.
    const changed = await collectContext(
      {
        ...task,
        intent,
        beforeGrantCheck: async () => {
          methodVersions.n1 = `sha256:${'2'.repeat(64)}`
        }
      },
      local,
      [vault.id]
    )
    expect(changed).toEqual({ text: '', references: [], unavailable: 1 })
    expect(outbound).toBe(0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('drops withdrawn grants during a read and before drafting with multiple sources', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-revoke-'))
  try {
    const sourceId = vault.id
    const source = { ...vault, workspaceRoot: root }
    const other = { ...source, id: 'other' }
    const marks = openBookmarks(root)
    let active = true
    let onRead: (() => Promise<void>) | undefined
    const run = createGateway(
      async () => (active ? [source, other] : [other]),
      (s) => ({
        async search() {
          return [{ title: 'Test', reference: 'n1', summary: 'brief' }]
        },
        async read() {
          await onRead?.()
          return s.id === sourceId ? 'withdrawn text' : 'still granted'
        }
      }),
      marks
    )
    const hit = await run({ ...target, sourceId, action: 'search', query: 'book' })
    if (hit.action !== 'search') {
      throw new Error('Missing hit')
    }
    const citation = hit.hits[0]!.citation
    const pin = { action: 'bookmark', ...task, sourceId, citation, shared: true }
    await run({ ...target, sourceId, action: 'read', citation })
    await run(pin)
    const id = (await marks.snapshot(task)).items[0]!.id
    onRead = async () => {
      await run({ ...pin, shared: false })
    }
    expect(await run({ ...task, sourceId, action: 'reopen', id })).toMatchObject({
      reason: 'denied'
    })
    onRead = undefined
    await run(pin)
    const pinned = await collectContext(
      task,
      async (r) => {
        const reply = await run(r)
        if (r.action === 'reopen' && reply.action === 'read') {
          await run({ ...r, action: 'unpin' })
        }
        return reply
      },
      []
    )
    expect(pinned).toEqual({ text: '', references: [], unavailable: 1 })
    const searched = await collectContext(
      { ...task, query: 'book' },
      async (r) => {
        const reply = await run(r)
        if (r.action === 'read' && r.sourceId === sourceId && reply.action === 'read') {
          active = false
        }
        return reply
      },
      [sourceId, other.id]
    )
    expect(searched.unavailable).toBe(1)
    expect(searched.references.map((ref) => ref.sourceId)).toEqual([other.id])
    expect(searched.text).toContain('still granted')
    expect(searched.text).not.toContain('withdrawn text')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('omits only the changed version when a fixed search finishes before the last grant check', async () => {
  const methodVersions = { n1: `sha256:${'1'.repeat(64)}` }
  const source = { ...vault, workspaceRoot: tmpdir(), methodVersions }
  const other = { ...source, id: 'other', methodVersions: { ...methodVersions } }
  const run = createGateway(
    async () => [source, other],
    (s) => ({
      async search() {
        return [{ title: 'Guide', reference: 'n1', summary: 'brief' }]
      },
      async read() {
        return s.id === vault.id ? 'outdated excerpt' : 'current excerpt'
      }
    })
  )
  const result = await collectContext(
    {
      ...task,
      query: 'guide',
      beforeGrantCheck: async () => {
        methodVersions.n1 = `sha256:${'2'.repeat(64)}`
      }
    },
    run,
    [vault.id, other.id]
  )
  expect(result.unavailable).toBe(1)
  expect(result.references.map((ref) => ref.sourceId)).toEqual([other.id])
  expect(result.text).toContain('current excerpt')
  expect(result.text).not.toContain('outdated excerpt')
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
    const first = await collectContext(task, open(), [])
    expect(first.text).toContain(text)
    const followup = { ...task, previousText: first.text }
    expect((await collectContext(followup, open(), [])).text).toBe('')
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
    // A newly confirmed excerpt at the same URI must reach the next assignment.
    expect(await run({ ...target, sourceId, action: 'read', citation })).toMatchObject({ text })
    expect(await run(pin)).toEqual({ action: 'saved' })
    const second = await collectContext(followup, open(), [])
    expect(second.text).toContain('new version')
    expect(second.text).not.toContain('synthetic sample')
    expect(second.references).toEqual(first.references)
    const withdrawn = await collectContext(
      {
        ...followup,
        beforeGrantCheck: async () => {
          await run({ ...pin, shared: false })
        }
      },
      open(),
      []
    )
    expect(withdrawn).toEqual({ text: '', references: [], unavailable: 1 })
    expect(await run(pin)).toEqual({ action: 'saved' })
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
    const input=readFileSync(process.argv[5])
    const hash=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex')
    const delta_hash=hash(input)
    const {progress,summary}=JSON.parse(input)
    writeFileSync('note.md',summary)
    const body_text=readFileSync('note.md','utf8')
    const content_hash=hash(body_text)
    const doc={vault_id:'v',project:null,privacy:progress.privacy,note_id:progress.id,
      title:progress.id,summary,body_text,content_hash}
    writeFileSync('published.json',JSON.stringify({privacy_default:'internal',documents:[doc]}))
    const common={transaction_id:process.argv[3],receipt_hash:'demo',delta_hash}
    writeFileSync('receipt.json',JSON.stringify({...common,path_hashes:{'note.md':content_hash}}))
    console.log(JSON.stringify({...common,status:'written',inputs:[{delta_hash}],children:[{status:'written',binding:'engineering',vault_id:'v',receipt_path:'receipt.json',receipt_hash:'demo'}]}))
  `
    )
    await writeFile(
      join(script, 'lib', 'federated-vault-index.mjs'),
      `
    import {readFileSync} from 'node:fs'
    const publication=new URL('../../published.json',import.meta.url)
    export const readFederatedIndex=async()=>({index:JSON.parse(readFileSync(publication,'utf8'))})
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
    expect(await readFile(join(root, 'note.md'), 'utf8')).toBe(data.summary)
    const published = federated(source, async () => {})
    const [hit] = await published.search(data.progress.id)
    expect(hit?.reference).toBe(data.progress.id)
    expect(await published.read(hit!)).toBe(data.summary)
    const indexPath = join(script, 'lib', 'federated-vault-index.mjs')
    const index = await readFile(indexPath, 'utf8')
    const stale = `
      function stale(raw) {
        const index=JSON.parse(raw)
        index.documents[0].content_hash='previous'
        return index
      }
    `
    await writeFile(indexPath, index.replace('JSON.parse(', 'stale(') + stale)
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
