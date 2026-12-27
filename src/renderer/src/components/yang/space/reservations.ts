import type { Piece, Space, StoredPiece } from './types'

type Owner = { id: string; sessionId?: string }
type Reservations = Map<string, Map<string, Owner>>

// Scope draft lookups to a single snapshot. A studio preview must never write to the live ledger.
const bookings = new WeakMap<Space, Reservations>()

const home = /^(dept|office)\//

function sameRoster(a: string, b: string) {
  return a === b || (home.test(a) && home.test(b))
}

// A packed chair has no active occupant. Only its original room can recover the binding.
export function packSeat(space: Space, roomId: string, piece: StoredPiece) {
  const prior = bookings.get(space)?.get(roomId)?.get(piece.instanceId)
  const personId = piece.personId ?? prior?.id
  if (personId) {
    const sessionId = piece.personId ? piece.sessionId : prior?.sessionId
    piece.savedSeat = { roomId, personId, sessionId }
  }
  piece.personId = undefined
  piece.sessionId = undefined
}

export function unpackSeat(space: Space, roomId: string, piece: StoredPiece) {
  const saved = piece.savedSeat
  delete piece.savedSeat
  if (!saved || saved.roomId !== roomId) {
    return
  }
  const reassigned = space.rooms.some(
    (room) => sameRoster(room.id, roomId) && room.pieces.some((p) => p.personId === saved.personId)
  )
  if (!reassigned) {
    piece.personId = saved.personId
    piece.sessionId = saved.sessionId
  }
}

export function assignSeat(
  space: Space,
  roomId: string,
  piece: Piece,
  touched: Set<string>,
  personId?: string,
  sessionId?: string
) {
  if (personId) {
    for (const other of space.rooms) {
      if (!sameRoster(roomId, other.id)) {
        continue
      }
      for (const p of other.pieces) {
        if (p.personId === personId) {
          p.personId = undefined
          p.sessionId = undefined
          touched.add(other.id)
        }
      }
    }
    for (const p of space.storage) {
      if (p.savedSeat?.personId === personId && sameRoster(roomId, p.savedSeat.roomId)) {
        delete p.savedSeat
      }
    }
  }
  bookings.get(space)?.get(roomId)?.delete(piece.instanceId)
  piece.personId = personId
  piece.sessionId = personId ? sessionId : undefined
}

export function owners(space: Space, roomId: string) {
  let rooms = bookings.get(space)
  if (!rooms) {
    rooms = new Map()
    bookings.set(space, rooms)
  }
  let slots = rooms.get(roomId)
  if (!slots) {
    slots = new Map()
    rooms.set(roomId, slots)
  }
  return slots
}

export function inheritSeats(source: Space, draft: Space) {
  const rooms = bookings.get(source)
  if (rooms) {
    bookings.set(draft, structuredClone(rooms))
  }
}

export function loadSeats(space: Space, raw: string | null) {
  if (!raw) {
    return true
  }
  try {
    const rows: unknown = JSON.parse(raw)
    if (!Array.isArray(rows)) {
      return false
    }
    const rooms: Reservations = new Map()
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 4) {
        return false
      }
      const [room, slot, id, session] = row
      if (
        typeof room !== 'string' ||
        typeof slot !== 'string' ||
        typeof id !== 'string' ||
        (session !== null && typeof session !== 'string')
      ) {
        return false
      }
      const seats = rooms.get(room) ?? new Map<string, Owner>()
      seats.set(slot, { id, sessionId: session ?? undefined })
      rooms.set(room, seats)
    }
    bookings.set(space, rooms)
    return true
  } catch {
    return false
  }
}

export function serializeSeats(space: Space) {
  const rooms = bookings.get(space)
  return JSON.stringify(
    rooms
      ? [...rooms].flatMap(([room, slots]) =>
          [...slots].map(([slot, person]) => [room, slot, person.id, person.sessionId ?? null])
        )
      : []
  )
}
