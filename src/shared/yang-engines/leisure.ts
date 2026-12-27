import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const leisureKinds = ['wear', 'place', 'visit', 'design', 'produce', 'seat'] as const
const key = lazyZodSchema(() => z.string().trim().min(1).max(180))
export const leisureChoice = lazyZodSchema(() =>
  z
    .object({
      kind: z.enum(leisureKinds),
      id: key,
      label: z.string().trim().min(1).max(80),
      peerId: key.optional()
    })
    .strict()
)
const count = lazyZodSchema(() => z.number().int().nonnegative())
const department = lazyZodSchema(() =>
  z
    .object({
      people: count,
      paired: count,
      free: count,
      unassigned: count,
      requested: count,
      busy: count,
      idle: count
    })
    .strict()
    .refine(
      (r) =>
        r.busy + r.idle <= r.people &&
        r.unassigned <= r.people &&
        r.requested <= r.unassigned &&
        r.free <= r.paired
    )
)
const previous = lazyZodSchema(() =>
  z
    .object({
      kind: z.enum([...leisureKinds, 'rest'] as const),
      outcome: z.enum([
        'applied',
        'draft',
        'pending',
        'blocked',
        'complete',
        'declined',
        'restored',
        'unknown'
      ])
    })
    .strict()
)
export type LeisureChoice = z.infer<typeof leisureChoice>
export const leisureOffer = lazyZodSchema(() =>
  z
    .object({
      botId: key,
      agent: key,
      mood: key,
      interests: z.array(key).max(6),
      department: department.optional(),
      previous: previous.optional(),
      choices: z.array(leisureChoice).min(1).max(30)
    })
    .strict()
)
export type LeisureOffer = z.infer<typeof leisureOffer>
export const leisureRun = lazyZodSchema(() =>
  z.object({
    id: z.string().uuid(),
    botId: key,
    agent: key,
    at: z.number(),
    status: z.enum([
      'preparing',
      'running',
      'withheld',
      'unknown',
      'failed',
      'rest',
      'pending',
      'applied',
      'skipped'
    ]),
    choice: leisureChoice.optional(),
    reason: z.string().max(120).optional(),
    receipt: key.optional(),
    providerId: z.string().max(512).optional(),
    model: key.optional(),
    tokens: z.number().nonnegative().optional(),
    usd: z.number().nonnegative().optional()
  })
)
export type LeisureRun = z.infer<typeof leisureRun>
export type LeisureState = { enabled: boolean; runs: LeisureRun[]; revision: number }
export const leisureRequest = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.object({ action: z.literal('read') }),
    z.object({ action: z.literal('switch'), enabled: z.boolean() }),
    z.object({ action: z.literal('offer'), ticket: key, offers: z.array(leisureOffer).max(256) }),
    z.object({ action: z.literal('ack'), id: key, receipt: key.optional() })
  ])
)
export type LeisureRequest = z.infer<typeof leisureRequest> & { profile: string }
export type LeisureEvent =
  | { kind: 'state'; state: LeisureState }
  | { kind: 'ask'; ticket: string }
  | { kind: 'apply'; run: LeisureRun; revision: number }
export type LeisureNotice = LeisureEvent & { profile: string }
export type LeisureBridge = (request: LeisureRequest) => Promise<LeisureState>
export type LeisureWatch = (callback: (notice: LeisureNotice) => void) => () => void

// A reserved UUID namespace keeps these sessions tool-free even after a crash and restart.
export const LEISURE_PREFIX = '794c6569-7375-'
export function isLeisureSession(id: string) {
  return id.startsWith(LEISURE_PREFIX)
}
