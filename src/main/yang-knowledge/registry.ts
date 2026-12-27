import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { Choice, KnowledgeScope, KnowledgeReply } from '../../shared/yang-knowledge'
import { readProfileFile, saveProfileFile } from './profile-file'
import type { Store } from '../persistence/loading-store/store'
import { getBotMcpWorkspaceKey } from '../bots/bot-project-session-context'
import { withLocalMethods } from './local-methods'
import { policySchema, secureEndpoint, type Binding, type manageSchema } from './policy'

type Target = KnowledgeScope & { id: string }
const overlay = lazyZodSchema(() =>
  z.strictObject({
    added: policySchema.refine((rows) =>
      rows.every((s) => s.kind !== 'federated' || !s.localMethods)
    ),
    disabled: z.array(
      z.strictObject({ personId: z.string(), projectId: z.string(), id: z.string() })
    )
  })
)
const same = (a: KnowledgeScope, b: KnowledgeScope) =>
  a.personId === b.personId && a.projectId === b.projectId
const equal = (a: Target, b: Target) => same(a, b) && a.id === b.id

async function file(path: string) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (errnoCodeOrUnknown(error) === 'ENOENT') {
      return null
    }
    throw error
  }
}

function profiles() {
  return Object.keys(process.env).flatMap((key) => {
    const id = /^YANG_EMPLOYEE_([A-Z0-9_]+)_TOKEN$/.exec(key)?.[1]
    const url = id && process.env[`YANG_EMPLOYEE_${id}_URL`]
    if (!id || !url || !process.env[key]) {
      return []
    }
    try {
      const origin = secureEndpoint(url).origin
      return [{ id, name: id, baseUrl: origin, tokenEnv: key }]
    } catch {
      return []
    }
  })
}

function botContext(scope: KnowledgeScope, store?: Store) {
  const bot = store?.getBots().find((b) => b.id === scope.personId)
  if (!bot?.hostMcpServers) {
    return null
  }
  return { agent: bot.agent, workspaceKey: getBotMcpWorkspaceKey(bot, store) }
}

async function servers(context: NonNullable<ReturnType<typeof botContext>>): Promise<Choice[]> {
  const { mcpServerEntriesForLaunch } = await import('../mcp-servers/mcp-host-list-launch')
  const { entries, sharedProcesses } = await mcpServerEntriesForLaunch(context.agent, {
    key: context.workspaceKey
  })
  return entries.flatMap(({ id, server }) =>
    id && ('url' in server || sharedProcesses.get(server.name) === id)
      ? [{ id, name: server.name }]
      : []
  )
}

export function createRegistry(root: string, store?: Store) {
  const path = join(root, 'yang-knowledge-managed.json')
  // A restored binding can be byte-identical. Only fresh requests may use it.
  let revision = 0
  const restored = new Map<string, number>()
  const key = (s: Target) => JSON.stringify([s.personId, s.projectId, s.id])
  const generation = (s?: Target) => (s ? (restored.get(key(s)) ?? 0) : revision)
  const picks = new Map<
    string,
    { scope: KnowledgeScope; workspaceRoot: string; vaults: Choice[]; expires: number }
  >()
  async function snapshot(scope?: KnowledgeScope) {
    const [original, raw] = await Promise.all([
      file(join(root, 'yang-knowledge.json')),
      readProfileFile(path)
    ])
    const configured = policySchema.parse(JSON.parse(original?.replace(/^\uFEFF/, '') ?? '[]'))
    const changes = overlay.parse(raw === null ? { added: [], disabled: [] } : JSON.parse(raw))
    const legacy = await withLocalMethods(configured, changes.added, root, store, scope)
    const bindings = policySchema.parse([
      ...legacy.filter((s) => !changes.disabled.some((d) => equal(d, s))),
      ...changes.added
    ])
    return { legacy, raw, changes, bindings }
  }
  async function load(scope?: KnowledgeScope) {
    const { bindings, changes } = await snapshot(scope)
    return bindings.filter((s) => {
      if (!changes.added.some((a) => equal(a, s))) {
        return true
      }
      if (s.kind === 'employee') {
        return profiles().some((p) => p.tokenEnv === s.tokenEnv && p.baseUrl === s.baseUrl)
      }
      if (s.kind !== 'mcp') {
        return true
      }
      const context = botContext(s, store)
      return context?.agent === s.agent && context.workspaceKey === s.workspaceKey
    })
  }
  async function manage(r: z.output<typeof manageSchema>): Promise<KnowledgeReply> {
    const scope = { personId: r.personId, projectId: r.projectId }
    const { legacy, raw, changes, bindings } = await snapshot(scope)
    const denied = { action: 'error', reason: 'denied' } as const
    const context = botContext(scope, store)
    const check = async () => {
      if (!context || JSON.stringify(botContext(scope, store)) !== JSON.stringify(context)) {
        throw new Error('Access changed')
      }
    }
    if (r.action === 'submit') {
      const source = bindings.find((s) => same(s, scope) && s.id === r.sourceId)
      if (
        source?.kind !== 'federated' ||
        !source.hubWriter ||
        !source.noteIds?.length ||
        source.privacy !== 'internal'
      ) {
        return denied
      }
      const { submitDelta } = await import('./submit')
      return submitDelta(source, async () => {
        if (!(await load()).some((s) => JSON.stringify(s) === JSON.stringify(source))) {
          throw new Error('Binding changed')
        }
      })
    }
    if (r.action === 'catalog') {
      const choices = context ? await servers(context).catch(() => null) : []
      const available = await load(scope)
      return {
        action: 'catalog',
        catalog: {
          servers: choices ?? [],
          mcpStatus: !store || choices === null ? 'offline' : context ? 'ready' : 'disabled',
          employees: profiles().map(({ id, name }) => ({ id, name })),
          inactive: changes.added
            .filter((s) => same(scope, s) && !available.some((a) => equal(a, s)))
            .map(({ id, name }) => ({ id, name })),
          disabled: legacy
            .filter((s) => same(scope, s) && changes.disabled.some((d) => equal(d, s)))
            .map(({ id, name }) => ({ id, name }))
        }
      }
    }
    if (r.action === 'tools') {
      if (!context) {
        return denied
      }
      const { inspectTools } = await import('./mcp')
      return {
        action: 'tools',
        tools: await inspectTools({ ...context, serverId: r.serverId }, check)
      }
    }
    if (r.action === 'pick') {
      const { pickFederation } = await import('./vault-picker')
      const selection = await pickFederation()
      if (!selection) {
        return { action: 'cancelled' }
      }
      const ticket = randomUUID()
      picks.clear()
      picks.set(ticket, { scope, ...selection, expires: Date.now() + 600_000 })
      return { action: 'pick', ticket, vaults: selection.vaults }
    }
    if (r.action === 'projects') {
      const pick = picks.get(r.ticket)
      if (
        !pick ||
        !same(scope, pick.scope) ||
        pick.expires < Date.now() ||
        !pick.vaults.some((v) => v.id === r.vaultId)
      ) {
        return denied
      }
      const { federated } = await import('./federation')
      const port = federated(
        { workspaceRoot: pick.workspaceRoot, project: '', vaultId: r.vaultId, privacy: r.privacy },
        async () => {
          if (!picks.has(r.ticket) || pick.expires < Date.now()) {
            throw new Error('Expired')
          }
        }
      )
      return { action: 'projects', projects: await port.projects() }
    }
    if (r.action === 'remove' || r.action === 'restore') {
      const item = { ...scope, id: r.sourceId }
      if (r.action === 'restore') {
        if (!legacy.some((s) => equal(s, item))) {
          return denied
        }
        changes.disabled = changes.disabled.filter((s) => !equal(s, item))
      } else {
        if (!bindings.some((s) => equal(s, item))) {
          return denied
        }
        if (legacy.some((s) => equal(s, item))) {
          changes.disabled.push(item)
        }
        changes.added = changes.added.filter((s) => !equal(s, item))
      }
    } else {
      const base = { ...scope, id: randomUUID(), name: r.name }
      const source = r.source
      let added: Binding
      if (source.kind === 'mcp') {
        if (!context) {
          return denied
        }
        const { inspectTools } = await import('./mcp')
        const tools = await inspectTools({ ...context, serverId: source.serverId }, check)
        const supports = (name: string, field: string, writing = false) =>
          tools.some(
            (t) =>
              t.name === name &&
              (t.inputs.length === 0 || t.inputs.includes(field)) &&
              (writing ? t.readOnly !== true : t.readOnly !== false)
          )
        if (
          !supports(source.searchTool, 'query') ||
          !supports(source.readTool, source.readKey) ||
          (source.writeTool &&
            (!supports(source.writeTool, 'text', true) ||
              [source.readTool, source.searchTool].includes(source.writeTool)))
        ) {
          return denied
        }
        added = { ...base, ...source, ...context }
      } else if (source.kind === 'employee') {
        const profile = profiles().find((p) => p.id === source.profile)
        if (!profile) {
          return denied
        }
        added = {
          ...base,
          kind: 'employee',
          purpose: source.purpose,
          baseUrl: profile.baseUrl,
          tokenEnv: profile.tokenEnv
        }
      } else {
        const pick = picks.get(source.ticket)
        if (
          !pick ||
          !same(scope, pick.scope) ||
          pick.expires < Date.now() ||
          !pick.vaults.some((v) => v.id === source.vaultId)
        ) {
          return denied
        }
        added = {
          ...base,
          kind: 'federated',
          workspaceRoot: pick.workspaceRoot,
          noteIds: source.noteIds,
          hubWriter:
            source.hubWriter && source.privacy === 'internal' && Boolean(source.noteIds?.length),
          project: source.project,
          vaultId: source.vaultId,
          privacy: source.privacy
        }
      }
      if (bindings.some((s) => same(s, scope) && s.name === added.name)) {
        return denied
      }
      changes.added.push(added)
    }
    policySchema.parse([
      ...legacy.filter((s) => !changes.disabled.some((d) => equal(d, s))),
      ...changes.added
    ])
    const text = JSON.stringify(overlay.parse(changes), null, 2)
    if (!(await saveProfileFile(path, raw, text))) {
      throw new Error('Concurrent change')
    }
    if (r.action === 'restore') {
      restored.set(key({ ...scope, id: r.sourceId }), ++revision)
    }
    return { action: 'saved' }
  }
  return { load, manage, generation }
}
