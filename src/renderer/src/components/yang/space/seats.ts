import { chair } from './geometry'
import { roomFor } from './layout'
import { owners } from './reservations'
import type { Piece, RoomRef, Space, SpaceEdit } from './types'

type Member = { botId: string; sessionId: string }

// Deterministic fallback for unpinned chairs. No directory or layout writes on room entry.
// Use the whole department, not the current page of people or a visiting colleague.
export function seatAssignments(
  room: RoomRef,
  roster: readonly string[],
  space: Space,
  members?: readonly Member[]
): Map<string, Piece> {
  const { pieces } = roomFor(room, space)
  const seats = pieces.filter(chair)
  const previous = owners(space, room.id)
  const sessions = new Map(members?.map((m) => [m.botId, m.sessionId]))
  const available = new Set(roster.filter((id) => !members || members.some((m) => m.botId === id)))
  const result = new Map<string, Piece>()
  const vacant = new Set(seats)
  function occupy(seat: Piece, id: string, sessionId?: string) {
    if (sessionId && sessions.get(id) !== sessionId) {
      return
    }
    if (vacant.has(seat) && available.delete(id)) {
      result.set(id, seat)
      vacant.delete(seat)
    }
  }
  for (const seat of seats) {
    if (seat.personId) {
      occupy(seat, seat.personId, seat.sessionId)
    }
  }
  for (const seat of vacant) {
    const owner = previous.get(seat.instanceId)
    if (owner) {
      occupy(seat, owner.id, owner.sessionId)
    }
  }
  // Recover unlabelled legacy seats with a pinned personal tool before filling in roster order.
  for (const seat of vacant) {
    const tool =
      seat.parentId &&
      pieces.find((p) => p.tool && (p.instanceId === seat.parentId || p.parentId === seat.parentId))
        ?.tool
    if (tool) {
      occupy(seat, tool.personId)
    }
  }
  for (const seat of vacant) {
    const reserved = pieces.some(
      (p) =>
        seat.parentId && p.tool && (p.instanceId === seat.parentId || p.parentId === seat.parentId)
    )
    if (reserved) {
      continue
    }
    const next = available.values().next()
    if (next.done) {
      break
    }
    occupy(seat, next.value)
  }
  for (const [id, seat] of result) {
    previous.set(seat.instanceId, { id, sessionId: sessions.get(id) })
  }
  return result
}

// Shared with engineering. "No saved owner" does not mean a chair is available.
export function seatInventory(
  room: RoomRef,
  roster: readonly string[],
  space: Space,
  members?: readonly Member[]
) {
  const assigned = seatAssignments(room, roster, space, members)
  const occupied = new Set<string>()
  const retain: SpaceEdit[] = []
  for (const [personId, piece] of assigned) {
    const { instanceId } = piece
    const sessionId = members?.find((m) => m.botId === personId)?.sessionId
    occupied.add(instanceId)
    if (personId !== piece.personId || sessionId !== piece.sessionId) {
      retain.push({ type: 'assign', room, instanceId, personId, sessionId })
    }
  }
  const { pieces } = roomFor(room, space)
  const free = pieces.filter(
    (p) =>
      chair(p) &&
      !occupied.has(p.instanceId) &&
      p.parentId &&
      pieces.some((d) => d.kindId === 'desk' && d.instanceId === p.parentId)
  )
  return { assigned, occupied, free, retain }
}
