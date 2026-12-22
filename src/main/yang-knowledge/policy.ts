import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

const id = lazyZodSchema(() =>
  z
    .string()
    .min(1)
    .max(256)
    .refine((value) => value.trim() === value)
)
const scope = { personId: id, projectId: id }
const target = { ...scope, sourceId: id }
export const requestSchema = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.strictObject({
      ...scope,
      action: z.literal('methods'),
      sourceIds: z.array(id).max(4).optional(),
      terms: z
        .array(
          z
            .string()
            .min(2)
            .max(32)
            .regex(/^[\p{L}]+$/u)
        )
        .min(1)
        .max(16)
    }),
    z.strictObject({ ...scope, action: z.literal('list') }),
    z.strictObject({ ...scope, action: z.literal('bookmarks'), taskId: id.optional() }),
    z.strictObject({
      ...target,
      action: z.literal('bookmark'),
      citation: z.uuid(),
      taskId: id.optional(),
      shared: z.boolean()
    }),
    z.strictObject({ ...target, action: z.literal('reopen'), id: z.uuid(), taskId: id.optional() }),
    z.strictObject({ ...target, action: z.literal('unpin'), id: z.uuid(), taskId: id.optional() }),
    z.strictObject({
      ...target,
      action: z.literal('search'),
      query: z.string().trim().min(1).max(500)
    }),
    z.strictObject({ ...target, action: z.literal('read'), citation: z.uuid() }),
    z.strictObject({
      ...target,
      action: z.literal('write'),
      text: z.string().trim().min(1).max(16000)
    })
  ])
)

const base = { id, name: id, ...scope }
const exactNotes = () => ({
  noteIds: z.array(id).min(1).max(128).optional(),
  hubWriter: z.boolean().optional()
})
export const manageSchema = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.strictObject({ ...scope, action: z.literal('catalog') }),
    z.strictObject({ ...target, action: z.literal('submit') }),
    z.strictObject({ ...scope, action: z.literal('pick') }),
    z.strictObject({
      ...scope,
      action: z.literal('projects'),
      ticket: z.uuid(),
      vaultId: id,
      privacy: z.enum(['public', 'internal'])
    }),
    z.strictObject({ ...scope, action: z.literal('tools'), serverId: id }),
    z.strictObject({ ...scope, action: z.literal('remove'), sourceId: id }),
    z.strictObject({ ...scope, action: z.literal('restore'), sourceId: id }),
    z.strictObject({
      ...scope,
      action: z.literal('attach'),
      name: id,
      source: z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('mcp'),
          serverId: id,
          searchTool: id,
          readTool: id,
          readKey: z.enum(['uri', 'id']),
          writeTool: id.optional()
        }),
        z.strictObject({
          kind: z.literal('employee'),
          profile: id,
          purpose: z.enum(['employee_training', 'hotel_static_service_questions'])
        }),
        z.strictObject({
          kind: z.literal('federated'),
          ticket: z.uuid(),
          ...exactNotes(),
          vaultId: id,
          project: id,
          privacy: z.enum(['public', 'internal'])
        })
      ])
    })
  ])
)
export const policySchema = lazyZodSchema(() =>
  z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          ...base,
          kind: z.literal('mcp'),
          serverId: id,
          workspaceKey: id,
          agent: id,
          searchTool: id,
          readTool: id,
          readKey: z.enum(['uri', 'id']).default('uri'),
          writeTool: id.optional()
        }),
        z.strictObject({
          ...base,
          kind: z.literal('employee'),
          baseUrl: z.url(),
          purpose: z.enum(['employee_training', 'hotel_static_service_questions']),
          tokenEnv: z.string().regex(/^YANG_EMPLOYEE_[A-Z0-9_]+_TOKEN$/)
        }),
        z.strictObject({
          ...base,
          kind: z.literal('federated'),
          workspaceRoot: z.string().refine(isAbsolute),
          localMethods: z.literal(true).optional(),
          methodVersions: z.record(id, z.string().regex(/^sha256:[0-9a-f]{64}$/)).optional(),
          ...exactNotes(),
          project: id,
          vaultId: id,
          privacy: z.enum(['public', 'internal']).default('public')
        })
      ])
    )
    .max(512)
    .refine((rows) =>
      rows.every((s) => {
        if (s.kind !== 'federated' || !s.localMethods) {
          return s.personId !== '*' && s.projectId !== '*'
        }
        const versions = s.methodVersions
        return Boolean(
          s.personId === '*' &&
          s.projectId === '*' &&
          !s.hubWriter &&
          versions &&
          s.noteIds?.length &&
          Object.keys(versions).length === s.noteIds.length &&
          new Set(s.noteIds).size === s.noteIds.length &&
          s.noteIds.every((n) => Object.hasOwn(versions, n))
        )
      })
    )
    .refine(
      (rows) =>
        new Set(rows.map((r) => JSON.stringify([r.personId, r.projectId, r.id]))).size ===
        rows.length
    )
)

export type Binding = z.output<typeof policySchema>[number]
export type Reference = { reference: string; title: string; summary: string; version?: string }
export type SourcePort = {
  search(query: string): Promise<Reference[]>
  read(hit: Reference): Promise<string>
  write?(text: string): Promise<string>
}
export function secureEndpoint(value: string): URL {
  const url = new URL(value)
  if (
    url.username ||
    url.password ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  ) {
    throw new Error('Invalid endpoint')
  }
  return url
}
