import type { RoomLayout } from './layouts'

/** Bottom center of the sprite, in room percentages. A wall piece attaches to the wall. */
export type RoomPiece = {
  instanceId: string
  kindId: string
  parentId?: string
  x: number
  y: number
  width?: number
  height?: number
  depth?: number
  flipX?: boolean
}

export type RoomFinish = {
  id?: string
  floorStyleId?: string
  wallStyleId?: string
  /** Complete visible collection. An explicit empty array always clears the room. */
  pieces?: readonly RoomPiece[]
}

export type RoomTemplate = {
  floorStyleId: string
  wallStyleId: string
  pieces: RoomPiece[]
  layout: RoomLayout
}

export type PieceSize = {
  width: number
  height: number
  mount: 'floor' | 'wall' | 'table' | 'rug'
}

/** Source rectangle in image pixels. Destination x,y are top left in room percentages. */
export type RoomLayer = {
  id: string
  url: string
  rect: readonly [number, number, number, number]
  sheet: readonly [number, number]
  x: number
  y: number
  width: number
  height: number
  depth: number
  /** Project just floor-standing cutouts onto the ground, never their tabletop contents. */
  shadow?: boolean
  flipX?: boolean
}
