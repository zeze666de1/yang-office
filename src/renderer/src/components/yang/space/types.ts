import type { RoomPiece } from '../rooms/module-types'
import type { RoomLayout, RoomPoint } from '../rooms/layouts'

export type RoomRef = { id: string; key: string }
export type SpaceFloor = { id: string; title: string; code: string }
export type Origin = { orderId: string; ownerId?: string; costId?: string }
export type ToolLink = {
  itemId: string
  personId: string
  projectId?: string
  station: 'gear' | 'wiring' | 'discovery'
}
export type Piece = RoomPiece & {
  parentId?: string
  personId?: string
  sessionId?: string
  tool?: ToolLink
  origin?: Origin
}
export type StoredPiece = Piece & {
  savedSeat?: { roomId: string; personId: string; sessionId?: string }
}
export type RoomPlan = RoomRef & {
  floorStyleId: string
  wallStyleId: string
  pieces: Piece[]
}
export type Office = {
  id: string
  title: string
  floorId: string
  key: string
  departmentId?: string
}
export type Space = {
  version: 1
  revision: number
  floors: SpaceFloor[]
  offices: Office[]
  moves: { roomId: string; floorId: string; order?: number }[]
  rooms: RoomPlan[]
  storage: StoredPiece[]
}
export type SpaceEdit =
  | { type: 'addFloor'; title: string; id?: string }
  | { type: 'addRoom'; office: Office }
  | { type: 'moveRoom'; roomId: string; floorId: string; order?: number }
  | { type: 'finish'; room: RoomRef; floorStyleId?: string; wallStyleId?: string }
  | { type: 'put'; room: RoomRef; piece: Piece }
  | {
      type: 'move'
      room: RoomRef
      instanceId: string
      x: number
      y: number
      to?: RoomRef
      parentId?: string
    }
  | { type: 'rotate' | 'remove'; room: RoomRef; instanceId: string }
  | { type: 'restore'; room: RoomRef; instanceId: string; x: number; y: number; parentId?: string }
  | { type: 'assign'; room: RoomRef; instanceId: string; personId?: string; sessionId?: string }
  | { type: 'bind'; room: RoomRef; instanceId: string; tool?: ToolLink }
  | { type: 'reset'; room: RoomRef }

export type SpaceResult =
  | { ok: true; space: Space }
  | { ok: false; error: string; instanceId?: string }

export type SpaceSeat = {
  instanceId: string
  personId?: string
  sessionId?: string
  stand: RoomPoint
  visit: RoomPoint
}
export type SpaceLayout = {
  revision: number
  plan: RoomPlan
  layout: RoomLayout
  obstacles: [number, number, number, number][]
  seats: SpaceSeat[]
  visits: Map<string, RoomPoint>
  anchors: Map<string, string>
}
