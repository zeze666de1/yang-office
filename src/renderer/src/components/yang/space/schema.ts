import * as z from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import type { Space } from './types'

export function emptySpace(): Space {
  return { version: 1, revision: 0, floors: [], offices: [], moves: [], rooms: [], storage: [] }
}

export const spaceSchema = lazyZodSchema(() => {
  const id = z
    .string()
    .min(1)
    .max(1024)
    .regex(/^[^\p{Cc}]+$/u)
  const title = id.trim().min(1).max(48)
  const point = z.number().min(0).max(100)
  const piece = z.strictObject({
    instanceId: id,
    kindId: id,
    x: point,
    y: point,
    width: point.positive().optional(),
    height: point.positive().optional(),
    depth: z.number().min(-100).max(200).optional(),
    flipX: z.boolean().optional(),
    parentId: id.optional(),
    personId: id.optional(),
    sessionId: id.optional(),
    tool: z
      .strictObject({
        itemId: id,
        personId: id,
        projectId: id.optional(),
        station: z.enum(['gear', 'wiring', 'discovery'])
      })
      .optional(),
    origin: z
      .strictObject({ orderId: id, ownerId: id.optional(), costId: id.optional() })
      .optional()
  })
  const office = z.strictObject({
    id,
    title,
    floorId: id,
    key: id,
    departmentId: id.optional()
  })
  const room = z.strictObject({
    id,
    key: id,
    floorStyleId: id,
    wallStyleId: id,
    pieces: z.array(piece).max(256)
  })
  const move = z.strictObject({
    roomId: id,
    floorId: id,
    order: z.number().int().nonnegative().optional()
  })
  return z
    .strictObject({
      version: z.literal(1),
      revision: z.number().int().nonnegative(),
      floors: z.array(z.strictObject({ id, title, code: id })).max(100),
      offices: z.array(office).max(1024),
      moves: z.array(move).max(4096),
      rooms: z.array(room).max(4096),
      storage: z
        .array(
          piece.extend({
            savedSeat: z
              .strictObject({ roomId: id, personId: id, sessionId: id.optional() })
              .optional()
          })
        )
        .max(4096)
    })
    .refine(distinctIds)
})

function distinctIds(doc: Space) {
  const all = doc.rooms.flatMap((r) => r.pieces).concat(doc.storage)
  return (
    [doc.floors, doc.offices, doc.rooms].every(
      (list) => new Set(list.map((item) => item.id)).size === list.length
    ) &&
    new Set(all.map((p) => p.instanceId)).size === all.length &&
    new Set(doc.moves.map((item) => item.roomId)).size === doc.moves.length &&
    doc.rooms.every((r) => uniquePieces(r.pieces)) &&
    uniquePieces(doc.storage)
  )
}

function uniquePieces(list: Space['storage']) {
  const ids = new Set(list.map((p) => p.instanceId))
  return (
    ids.size === list.length &&
    list.every(
      (p) =>
        (!p.parentId || (p.instanceId !== p.parentId && ids.has(p.parentId))) &&
        (!p.sessionId || !!p.personId)
    )
  )
}
