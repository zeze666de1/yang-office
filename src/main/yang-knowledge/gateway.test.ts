import { once } from 'node:events'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { expect, it, vi } from 'vitest'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  LATEST_PROTOCOL_VERSION
} from '@modelcontextprotocol/sdk/types.js'
import { agentSessionPeer } from '../mcp-servers/shared-process/shared-mcp-peer'
import { createGateway } from './gateway'
import { connect } from './sources'
import { federated } from './federation'
import { createRegistry } from './registry'
import { makeTestBot } from '../../shared/bots/bot.test-fixture'
import { getOrcaProfileDataFile } from '../../shared/orca-profiles/profile-state-storage-paths'
import { Store } from '../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../persistence/persistence-test-harness'
import type { Binding } from './policy'

let folder: string
vi.mock('../mcp-servers/mcp-host-list-folder', () => ({ mcpHostListFolder: () => folder }))

const scope = { personId: 'person-a', projectId: 'project-a' }
const third = {
  ...scope,
  id: 'three',
  name: 'Third',
  kind: 'mcp',
  agent: 'codex',
  workspaceKey: 'key',
  serverId: 'testserver',
  searchTool: 'search',
  readTool: 'fetch',
  readKey: 'id',
  writeTool: 'save'
} as const
const query = { ...scope, action: 'search', sourceId: 'three', query: 'library' }
const write = { ...scope, action: 'write', sourceId: 'three', text: 'synthetic' }

it('binds search, read and write across three sources and revocation', async () => {
  const stored = new Map<string, string>()
  const server = createServer(async (req, res) => {
    const path = req.url ?? ''
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    const { peer } = agentSessionPeer({
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: 'synthetic', version: '1' }
    })
    peer.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: ['search', 'fetch', 'save'].map((name) => ({
        name,
        inputSchema: { type: 'object' as const }
      }))
    }))
    peer.setRequestHandler(CallToolRequestSchema, ({ params }) => {
      const args = params.arguments
      if (params.name === 'save') {
        stored.set(path, String(args?.text))
      }
      const data =
        params.name === 'search'
          ? { results: [{ id: 'ref', title: String(args?.query) }] }
          : params.name === 'fetch'
            ? { id: args?.id, text: stored.get(path) ?? 'blank' }
            : { receipt: 'receipt-a' }
      return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] }
    })
    await peer.connect(transport)
    res.on('close', () => void peer.close())
    await transport.handleRequest(req, res)
  })
  folder = await mkdtemp(join(tmpdir(), 'yang-knowledge-'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Missing port')
    }
    const url = `http://127.0.0.1:${address.port}`
    await mkdir(join(folder, '.orca'))
    const configure = async (on: string[]) =>
      writeFile(
        join(folder, '.orca', 'bot-tools.json'),
        JSON.stringify({
          servers: ['sourceone', 'sourcetwo', 'testserver'].map((id) => ({
            name: id,
            id,
            url: `${url}/${id}`,
            workspaces: { later: false, on, off: [] }
          }))
        })
      )
    await configure(['key', 'folder:sample'])
    const store = createSqliteTestStore(Store, {
      dataFile: getOrcaProfileDataFile('local-default', folder)
    })
    const bot = makeTestBot({
      id: scope.personId,
      agent: 'codex',
      folderWorkspaceId: 'sample',
      hostMcpServers: true
    })
    store.saveBot(bot)
    const registry = createRegistry(folder, store)
    const { personId, projectId, id, name, agent, workspaceKey, ...source } = third
    expect(
      await registry.manage({ ...scope, action: 'tools', serverId: source.serverId })
    ).toMatchObject({ tools: [{ name: 'search' }, { name: 'fetch' }, { name: 'save' }] })
    expect(await registry.manage({ personId, projectId, name, action: 'attach', source })).toEqual({
      action: 'saved'
    })
    const added = await registry.load()
    expect(added).toMatchObject([{ agent, workspaceKey: 'folder:sample' }])
    store.saveBot({ ...bot, hostMcpServers: false })
    expect(await registry.load()).toEqual([])
    store.saveBot(bot)
    const remove = { ...scope, action: 'remove' as const, sourceId: added[0]!.id }
    expect(await registry.manage({ ...remove, projectId: 'other' })).toMatchObject({
      reason: 'denied'
    })
    expect(await registry.manage(remove)).toEqual({ action: 'saved' })
    expect(await registry.load()).toEqual([])
    const original = JSON.stringify([
      { ...source, personId, projectId, id, name, agent, workspaceKey }
    ])
    await writeFile(join(folder, 'yang-knowledge.json'), original)
    await registry.manage({ ...remove, sourceId: id })
    expect(await registry.load()).toEqual([])
    await registry.manage({ ...remove, action: 'restore', sourceId: id })
    expect(await registry.load()).toEqual([third])
    expect(await readFile(join(folder, 'yang-knowledge.json'), 'utf8')).toBe(original)
    let rows: Binding[] = []
    const run = createGateway(async () => rows, connect)
    const list = { ...scope, action: 'list' }
    expect(await run(list)).toEqual({ action: 'list', sources: [] })
    const { writeTool: _, ...readOnly } = third
    rows = [
      { ...readOnly, id: 'one', serverId: 'sourceone' },
      { ...readOnly, id: 'two', serverId: 'sourcetwo' },
      third,
      { ...third, projectId: 'other' },
      { ...third, personId: 'other' }
    ]
    const available = await run(list)
    if (available.action !== 'list') {
      throw new Error('Missing list')
    }
    expect(available.sources.map((s) => [s.id, s.writable])).toEqual([
      ['one', false],
      ['two', false],
      ['three', true]
    ])
    expect(await run({ ...write, sourceId: 'two' })).toMatchObject({ reason: 'denied' })
    expect(await run({ ...write, projectId: 'other' }, scope)).toMatchObject({ reason: 'denied' })
    expect(stored.size).toBe(0)
    expect(await run(write)).toEqual({ action: 'write', receipt: 'receipt-a', verified: true })
    expect([...stored]).toEqual([['/testserver', 'synthetic']])
    for (const sourceId of ['one', 'two']) {
      const other = await run({ ...query, sourceId })
      if (other.action !== 'search') {
        throw new Error('Missing other source')
      }
      expect(
        await run({ ...scope, action: 'read', sourceId, citation: other.hits[0]!.citation })
      ).toEqual({ action: 'read', text: 'blank' })
    }
    const result = await run(query)
    expect(result).toMatchObject({
      action: 'search',
      hits: [{ reference: 'ref', title: 'library' }]
    })
    if (result.action !== 'search') {
      throw new Error('Missing query')
    }
    const read = { ...scope, action: 'read', sourceId: 'three', citation: result.hits[0]!.citation }
    expect(await run(read)).toEqual({ action: 'read', text: 'synthetic' })
    for (const change of [{ sourceId: 'one' }, { personId: 'other' }, { projectId: 'other' }]) {
      expect(await run({ ...read, ...change })).toMatchObject({ reason: 'expired' })
    }
    expect(await run({ ...read, uri: 'forged' })).toMatchObject({ reason: 'denied' })
    await configure(['other'])
    expect(await run(read)).toMatchObject({ reason: 'unavailable' })
    rows = []
    expect(await run(read)).toMatchObject({ reason: 'denied' })
    expect(await run(write)).toMatchObject({ reason: 'denied' })
  } finally {
    server.closeAllConnections()
    server.close()
    await closeTestStores()
    await rm(folder, { recursive: true, force: true })
  }
})

it('retires old citations and pending reads only for the restored source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-restore-'))
  try {
    const registry = createRegistry(root)
    await writeFile(
      join(root, 'yang-knowledge.json'),
      JSON.stringify([third, { ...third, id: 'other' }])
    )
    const toggle = { ...scope, sourceId: third.id }
    let restore = false
    const run = createGateway(
      registry.load,
      () => ({
        async search() {
          return [{ reference: 'ref', title: 'Title', summary: '' }]
        },
        async read() {
          if (restore) {
            restore = false
            await registry.manage({ ...toggle, action: 'remove' })
            await registry.manage({ ...toggle, action: 'restore' })
          }
          return 'example'
        }
      }),
      undefined,
      registry.generation
    )
    async function issue(sourceId: string) {
      const reply = await run({ ...query, sourceId })
      if (reply.action !== 'search') {
        throw new Error('Missing result')
      }
      return { ...scope, action: 'read', sourceId, citation: reply.hits[0]!.citation }
    }
    const first = await issue(third.id)
    const other = await issue('other')
    restore = true
    expect(await run(first)).toMatchObject({ reason: 'denied' })
    expect(await run(first)).toMatchObject({ reason: 'expired' })
    expect(await run(other)).toMatchObject({ text: 'example' })
    expect(await run(await issue(third.id))).toMatchObject({ text: 'example' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('filters before ranking and rechecks the publication on read', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yang-index-'))
  try {
    const source = {
      ...scope,
      kind: 'federated',
      id: 'one',
      name: 'One',
      workspaceRoot: root,
      vaultId: 'first',
      project: 'A',
      privacy: 'internal'
    } as const
    const doc = {
      note_id: 'ref',
      content_hash: 'v1',
      body_text: 'visible',
      privacy: 'public',
      project: 'A',
      vault_id: 'first'
    }
    const documents = [
      doc,
      { ...doc, note_id: 'archived', status: 'historical' },
      { ...doc, note_id: 'expired', temporal_status: 'expired' },
      { ...doc, project: 'B' },
      { ...doc, privacy: 'internal', project: 'hidden' },
      { ...doc, vault_id: 'second', project: 'not-in-first' }
    ]
    const lib = join(root, 'scripts', 'lib')
    await mkdir(lib, { recursive: true })
    const publish = () =>
      writeFile(
        join(lib, 'federated-vault-index.mjs'),
        `
    export const readFederatedIndex=async()=>({index:{privacy_default:'public',documents:${JSON.stringify(documents)}}})
    export const searchDocuments=index=>index.documents.map(d=>({note_id:d.note_id,title:'one',summary:''}))
  `
      )
    await publish()
    const port = federated(source, async () => {})
    expect(await port.projects()).toEqual(['A', 'B'])
    const hits = await port.search('visible')
    expect(hits).toHaveLength(1)
    expect(await port.read(hits[0]!)).toBe('visible')
    documents[0] = { ...doc, status: 'withdrawn' }
    await publish()
    await expect(port.read(hits[0]!)).rejects.toThrow()
    documents[0] = doc
    doc.content_hash = 'v2'
    await publish()
    await expect(port.read(hits[0]!)).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('discards in-flight results when authorization changes', async () => {
  let rows: Binding[] = [third]
  const run = createGateway(
    async () => rows,
    () => ({
      async search() {
        rows = []
        return [{ title: 'private', reference: 'item', summary: '' }]
      },
      async read() {
        return 'private'
      }
    })
  )
  expect(await run(query)).toEqual({ action: 'error', reason: 'denied' })
})

it('binds employee results to the granted purpose and published revision', async () => {
  const item = { uri: 'urn:hotel-kb:sample:1', title: 'Synthetic', content_hash: 'v1' }
  let purpose = 'employee_training'
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(chunk)
    }
    const data = JSON.parse(Buffer.concat(chunks).toString())
    if (req.method !== 'POST' || req.headers.authorization !== 'Bearer synthetic') {
      res.writeHead(403).end()
      return
    }
    const retrieval = { purpose }
    if (req.url === '/v1/knowledge/search' && data.query === 'library') {
      res.end(JSON.stringify({ results: [item], retrieval }))
    } else if (req.url === '/v1/knowledge/get' && data.uri === item.uri) {
      res.end(
        JSON.stringify({ object: { ...item, content: { value: 'Employee example' } }, retrieval })
      )
    } else {
      res.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  vi.stubEnv('YANG_EMPLOYEE_TEST_TOKEN', 'synthetic')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('No address')
    }
    const run = createGateway(
      async () => [
        {
          ...scope,
          id: 'three',
          name: 'Example',
          kind: 'employee',
          baseUrl: `http://127.0.0.1:${address.port}`,
          tokenEnv: 'YANG_EMPLOYEE_TEST_TOKEN',
          purpose: 'employee_training'
        }
      ],
      connect
    )
    const result = await run(query)
    if (result.action !== 'search') {
      throw new Error('Missing result')
    }
    const read = { ...scope, action: 'read', sourceId: 'three', citation: result.hits[0]!.citation }
    expect(await run(read)).toEqual({ action: 'read', text: 'Employee example' })
    item.content_hash = 'v2'
    expect(await run(read)).toMatchObject({ reason: 'unavailable' })
    purpose = 'hotel_static_service_questions'
    expect(await run(query)).toMatchObject({ reason: 'unavailable' })
    expect(await run(write)).toMatchObject({ reason: 'denied' })
  } finally {
    vi.unstubAllEnvs()
    server.closeAllConnections()
    server.close()
  }
})
