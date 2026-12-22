// All geometry is in percent of the cropped room, with the origin at top left.
export type RoomPoint = [x: number, y: number]
export type RoomInteraction = {
  id: string
  label: string
  stand: RoomPoint
  zone: [x: number, y: number, width: number, height: number]
}
export type RoomForeground = { outline: RoomPoint[]; depth: number }
export type RoomLayout = {
  spawn: RoomPoint
  /** Host behind the counter. The first interaction's stand is the visitor's side. */
  chair?: RoomPoint
  walkable: RoomPoint[]
  interactions: RoomInteraction[]
  foreground: RoomForeground[]
}

export function spot(
  id: string,
  label: string,
  stand: RoomPoint,
  zone: RoomInteraction['zone']
): RoomInteraction {
  return { id, label, stand, zone }
}

export function front(depth: number, outline: RoomPoint[]): RoomForeground {
  return { depth, outline }
}
