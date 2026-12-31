import { randomUUID } from 'node:crypto'
import { matchMethods } from './methods'
import { describe, fingerprint, forSource, type openBookmarks } from './bookmarks'
import type { KnowledgeScope, KnowledgeReply } from '../../shared/yang-knowledge'
import {
  policySchema,
  requestSchema,
  type Binding,
  type Reference,
  type SourcePort
} from './policy'

type Ticket = { binding: string; hit: Reference; expires: number; digest?: string }

export function createGateway(
  load: (scope?: KnowledgeScope) => Promise<unknown>,
  connect: (binding: Binding, check: () => Promise<void>) => SourcePort,
  bookmarks?: ReturnType<typeof openBookmarks>,
  generation: (source?: Binding) => number = () => 0
) {
  const tickets = new Map<string, Ticket>()
  return async (input: unknown, trusted?: KnowledgeScope): Promise<KnowledgeReply> => {
    const request = requestSchema.safeParse(input)
    const denied = { action: 'error', reason: 'denied' } as const
    if (!request.success) {
      return denied
    }
    const r = request.data
    const matches = (s: KnowledgeScope) => s.personId === r.personId && s.projectId === r.projectId
    if (trusted !== undefined && !matches(trusted)) {
      return denied
    }
    const started = generation()
    const allowed = async () =>
      policySchema
        .parse(await load(trusted ? undefined : { personId: r.personId, projectId: r.projectId }))
        .filter((s) => matches(s) && generation(s) <= started)
    let writing = false
    try {
      const sources = await allowed()
      const identify = (s: Binding) => JSON.stringify([generation(s), s])
      // A grant can change versions without changing its display id. Keep this
      // local stamp out of the citation and compare it at the final list read.
      const revision = (s?: Binding) =>
        s?.kind === 'federated' && s.methodVersions
          ? { grantRevision: fingerprint(identify(s)) }
          : {}
      if (r.action === 'methods') {
        if (trusted) {
          return denied
        }
        const reply = await matchMethods(sources, r.terms, r.sourceIds, allowed)
        return {
          ...reply,
          items: reply.items.map((item) => ({
            ...item,
            ...revision(sources.find((s) => s.id === item.sourceId))
          }))
        }
      }
      if (r.action === 'list') {
        return {
          action: 'list',
          sources: sources.map((s) => ({
            id: s.id,
            ...revision(s),
            name: s.name,
            kind: s.kind,
            ...(s.kind === 'federated' && s.methodVersions && s.noteIds?.length
              ? { intentDefault: true }
              : {}),
            writable: s.kind === 'mcp' && Boolean(s.writeTool),
            hubWriter:
              s.kind === 'federated' &&
              s.hubWriter === true &&
              s.privacy === 'internal' &&
              Boolean(s.noteIds?.length)
          }))
        }
      }
      if (r.action === 'bookmarks') {
        const { items } = bookmarks ? await bookmarks.snapshot(r) : { items: [] }
        return {
          action: 'bookmarks',
          items: items.filter((i) => sources.some((s) => forSource(i, s))).map(describe)
        }
      }
      const source = sources.find((s) => s.id === r.sourceId)
      if (!source) {
        return denied
      }
      const binding = identify(source)
      const current = async () => (await allowed()).some((s) => identify(s) === binding)
      const open = () =>
        connect(source, async () => {
          if (!(await current())) {
            throw new Error('Revoked')
          }
        })
      if (r.action === 'unpin' || r.action === 'reopen') {
        if (!bookmarks) {
          return denied
        }
        const { items, save } = await bookmarks.snapshot(r)
        const item = items.find((i) => i.id === r.id && forSource(i, source))
        if (!item) {
          return denied
        }
        if (r.action === 'unpin') {
          if (trusted || item.taskId !== r.taskId) {
            return denied
          }
          await save(item)
          return { action: 'saved' }
        }
        const text = await open().read({ ...item, summary: '' })
        // Replacing a shared bookmark with a private one also retires its old id.
        const latest = await bookmarks.snapshot(r)
        const kept = latest.items.some((i) => i.id === item.id && forSource(i, source))
        if (!kept || !(await current())) {
          return denied
        }
        if (fingerprint(text) !== item.digest) {
          return { action: 'error', reason: 'expired' }
        }
        return { action: 'read', text }
      }
      if (r.action === 'write') {
        if (source.kind !== 'mcp' || !source.writeTool) {
          return denied
        }
        const port = open()
        if (!port.write) {
          return denied
        }
        writing = true
        const receipt = await port.write(r.text)
        if (!(await current())) {
          return { action: 'error', reason: 'unconfirmed' }
        }
        let verified = false
        try {
          const found = await port.search(r.text.slice(0, 100))
          for (const hit of found.slice(0, 3)) {
            if ((await port.read(hit)) === r.text) {
              verified = true
              break
            }
          }
        } catch {
          /* The receipt remains valid while the source indexes the change. */
        }
        if (!(await current())) {
          return { action: 'error', reason: 'unconfirmed' }
        }
        return { action: 'write', receipt, verified }
      }
      if (r.action === 'read' || r.action === 'bookmark') {
        const ticket = tickets.get(r.citation)
        if (!ticket || ticket.binding !== binding || ticket.expires <= Date.now()) {
          return { action: 'error', reason: 'expired' }
        }
        if (r.action === 'bookmark') {
          if (!bookmarks || !ticket.digest || trusted) {
            return denied
          }
          await bookmarks.pin(r, source, ticket.hit, ticket.digest, r.shared)
          return { action: 'saved' }
        }
        const text = await open().read(ticket.hit)
        if (!(await current())) {
          return denied
        }
        ticket.digest = fingerprint(text)
        return { action: 'read', text, ...revision(source) }
      }
      const results = await open().search(r.query)
      if (!(await current())) {
        return denied
      }
      const hits = results.slice(0, 10).map((hit) => {
        const citation = randomUUID()
        tickets.set(citation, { binding, hit, expires: Date.now() + 15 * 60_000 })
        return { citation, title: hit.title, reference: hit.reference, summary: hit.summary }
      })
      for (const [key, ticket] of tickets) {
        if (tickets.size <= 1024 && ticket.expires > Date.now()) {
          break
        }
        tickets.delete(key)
      }
      return { action: 'search', hits }
    } catch {
      return { action: 'error', reason: writing ? 'unconfirmed' : 'unavailable' }
    }
  }
}
