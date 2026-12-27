import { z } from 'zod'
import { redactBotText } from './bots/bot-text-scan'
import { lazyZodSchema } from './schema/lazy-zod-schema'

const fileIntents = ['verify', 'existing'] as const
export type HistoryFileIntent = (typeof fileIntents)[number]

export const HistoryRequest = lazyZodSchema(() => {
  const position = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  return z
    .object({
      botId: z.string().min(1).max(256),
      query: z.string().trim().max(128).optional(),
      day: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      revision: z.string().min(1).max(128).optional(),
      window: z
        .discriminatedUnion('kind', [
          z.object({ kind: z.literal('before'), at: position }).strict(),
          z.object({ kind: z.literal('after'), at: position }).strict(),
          z.object({ kind: z.literal('around'), at: position }).strict(),
          z
            .object({
              kind: z.literal('reveal'),
              at: position,
              slot: position,
              intent: z.enum(fileIntents).optional()
            })
            .strict(),
          z.object({ kind: z.literal('part'), at: position, part: position }).strict()
        ])
        .optional()
    })
    .strict()
    .refine((request) => !request.window || request.revision)
})

export type HistoryRequest = z.infer<typeof HistoryRequest>
export type HistoryFile = {
  slot: number
  name: string
  state: 'current' | 'changed' | 'missing' | 'outside' | 'blocked'
  revealed?: true
}
export type HistoryLine = {
  files?: HistoryFile[]
  index: number
  role: 'user' | 'assistant'
  at: number | null
  text: string
  part: number
  parts: number
}

export type HistoryPage = {
  status: 'ok'
  botId: string
  revision: string
  total: number
  matches: number
  start: number
  rows: HistoryLine[]
}
export type HistoryResult =
  | HistoryPage
  | { status: 'file'; botId: string; file: HistoryFile }
  | { status: 'unavailable' | 'missing' | 'no-journal' | 'invalid' | 'changed' | 'failed' }
export type HistoryBridge = (request: HistoryRequest) => Promise<HistoryResult>

export function beijingDay(at: number) {
  return new Date(at + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export type HistoryRow = Pick<HistoryLine, 'index' | 'role' | 'at' | 'text'>
const PAGE = 12
const PART = 4096

function excerpt(row: HistoryRow, query?: string, requested?: number): HistoryLine {
  const hit = query ? row.text.toLowerCase().indexOf(query) : -1
  const boundary = (n: number) => {
    let i = n * PART
    // A search result should never split the matching word across two chunks.
    if (query && hit >= 0 && hit < i && hit + query.length > i) {
      i = hit + query.length
    }
    const code = row.text.charCodeAt(i)
    return code >= 0xdc00 && code <= 0xdfff ? i - 1 : i
  }
  const chunks = Math.ceil(row.text.length / PART)
  const parts = boundary(chunks - 1) >= row.text.length ? chunks - 1 : chunks
  const part = requested ?? Math.max(0, Math.min(Math.floor(hit / PART), parts - 1))
  return { ...row, part, parts, text: row.text.slice(boundary(part), boundary(part + 1)) }
}

export function historyPage(
  rows: HistoryRow[],
  request: HistoryRequest,
  revision: string
): HistoryResult {
  const { botId, day, window } = request
  const query = request.query?.toLowerCase()
  const base = { status: 'ok', botId, revision, total: rows.length } as const
  if (window?.kind === 'part') {
    const row = rows[window.at]
    const line = row && excerpt(row, query, window.part)
    if (!line || window.part >= line.parts) {
      return { status: 'invalid' }
    }
    return {
      ...base,
      rows: [line],
      start: row.index,
      matches: rows.length
    }
  }
  const context = window?.kind === 'around'
  const matching =
    context || (!query && !day)
      ? rows
      : rows.filter(
          (r) =>
            (!day || (r.at !== null && beijingDay(r.at) === day)) &&
            (!query || r.text.toLowerCase().includes(query))
        )
  const matches = matching.length
  if (window && window.at >= matches) {
    return { status: 'changed' }
  }
  const end = window?.kind === 'before' ? window.at : matches
  const start =
    window?.kind === 'after'
      ? window.at + 1
      : window?.kind === 'around'
        ? Math.max(0, Math.min(window.at - PAGE / 2, matches - PAGE))
        : Math.max(0, end - PAGE)
  const lines = matching.slice(start, Math.min(end, start + PAGE)).map((r) => excerpt(r, query))
  return { ...base, start, matches, rows: lines }
}

const messageSchema = lazyZodSchema(() =>
  z.object({
    role: z.enum(['user', 'assistant']),
    timestamp: z.string().nullable(),
    text: z.string()
  })
)

// Keep the original order, including rows without a timestamp. Never match against hidden fields.
export function visibleHistory(messages: unknown[]): HistoryRow[] {
  const rows: HistoryRow[] = []
  for (const entry of messages) {
    const result = messageSchema.safeParse(entry)
    if (!result.success) {
      continue
    }
    const { role, timestamp, text } = result.data
    const value = redactBotText(text).text
    if (value.trim()) {
      const time = Date.parse(timestamp ?? '')
      const at = Number.isFinite(time) && Math.abs(time) < 8.64e15 - 86400000 ? time : null
      rows.push({ index: rows.length, role, at, text: value })
    }
  }
  return rows
}

export const HistoryReference = lazyZodSchema(() =>
  z.object({
    resolvedPath: z.string().optional(),
    file: z.string().min(1),
    status: z.enum(['readable', 'outside', 'missing', 'unchecked', 'blocked']),
    bytes: z.number().int().nonnegative().optional(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional()
  })
)
export type HistoryReference = z.infer<typeof HistoryReference> & { slot: number }

/** Only two complete import proofs for the exact same original may share a row. */
export function sameHistoryOriginal(a: HistoryReference, b: HistoryReference): boolean {
  return (
    a.status === 'readable' &&
    b.status === 'readable' &&
    a.resolvedPath !== undefined &&
    a.resolvedPath === b.resolvedPath &&
    a.bytes !== undefined &&
    a.bytes === b.bytes &&
    a.sha256 !== undefined &&
    a.sha256.toLowerCase() === b.sha256?.toLowerCase()
  )
}
