import { federated } from './federation'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { secureEndpoint, type Binding, type SourcePort } from './policy'

const title = lazyZodSchema(() => z.string().min(1).max(512))
const ref = lazyZodSchema(() => z.string().min(1).max(2048))
const body = lazyZodSchema(() => z.string().min(1).max(256000))
const row = lazyZodSchema(() =>
  z.object({
    uri: ref.regex(/^urn:hotel-kb:[a-z0-9-]+:[A-Za-z0-9._~-]+$/),
    title,
    content_hash: ref
  })
)

function employee(source: Extract<Binding, { kind: 'employee' }>): SourcePort {
  const post = async (method: 'search' | 'get', payload: object) => {
    const token = process.env[source.tokenEnv]
    if (!token) {
      throw new Error('Missing credential')
    }
    const response = await fetch(
      new URL(`/v1/knowledge/${method}`, secureEndpoint(source.baseUrl)),
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      }
    )
    if (!response.ok) {
      throw new Error('Knowledge unavailable')
    }
    const result: unknown = await response.json()
    z.object({ retrieval: z.object({ purpose: z.literal(source.purpose) }) }).parse(result)
    return result
  }
  return {
    async search(query) {
      const result = await post('search', { query, limit: 10 })
      return z
        .object({ results: z.array(row).max(10) })
        .parse(result)
        .results.map((r) => ({
          title: r.title,
          reference: r.uri,
          summary: '',
          version: r.content_hash
        }))
    },
    async read(hit) {
      const result = await post('get', { uri: hit.reference })
      const { object } = z
        .object({ object: row.extend({ content: z.object({ value: body }) }) })
        .parse(result)
      if (object.uri !== hit.reference || object.content_hash !== hit.version) {
        throw new Error('Changed')
      }
      return object.content.value
    }
  }
}

const mcpHit = lazyZodSchema(() =>
  z.object({
    id: ref.optional(),
    uri: ref.optional(),
    title,
    summary: z.string().optional()
  })
)
function mcp(source: Extract<Binding, { kind: 'mcp' }>, check: () => Promise<void>): SourcePort {
  const call = async (tool: string, args: Record<string, string>): Promise<unknown> =>
    (await import('./mcp')).invoke(source, tool, args, check)
  return {
    async search(query) {
      const data = await call(source.searchTool, { query })
      const { results } = z.object({ results: z.array(mcpHit) }).parse(data)
      return results.slice(0, 10).map((r) => ({
        title: r.title,
        reference: ref.parse(r[source.readKey]),
        summary: r.summary?.slice(0, 500) ?? ''
      }))
    },
    async read(hit) {
      const data = await call(source.readTool, { [source.readKey]: hit.reference })
      const result = z.object({ id: ref.optional(), uri: ref.optional(), text: body }).parse(data)
      if (result[source.readKey] !== hit.reference) {
        throw new Error('Wrong reference')
      }
      return result.text
    },
    ...(source.writeTool
      ? {
          write: async (text: string) => {
            const data = await call(ref.parse(source.writeTool), { text })
            const result = z
              .object({ id: ref.optional(), uri: ref.optional(), receipt: ref.optional() })
              .parse(data)
            return ref.parse(result.receipt ?? result[source.readKey])
          }
        }
      : {})
  }
}

export function connect(source: Binding, check: () => Promise<void>): SourcePort {
  switch (source.kind) {
    case 'employee':
      return employee(source)
    case 'federated':
      return federated(source, check)
    case 'mcp':
      return mcp(source, check)
  }
}
