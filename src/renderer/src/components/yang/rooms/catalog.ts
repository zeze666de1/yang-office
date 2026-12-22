import harbor from '../../../../../../resources/yang/rooms/harbor.png'
import foundry from '../../../../../../resources/yang/rooms/foundry.png'
import archive from '../../../../../../resources/yang/rooms/archive.png'
import systems from '../../../../../../resources/yang/rooms/systems.png'
import atrium from '../../../../../../resources/yang/rooms/atrium.png'
import { harborRooms } from './harbor'
import { foundryRooms } from './foundry'
import { archiveRooms } from './archive'
import { systemsRooms } from './systems'
import { atriumRooms } from './atrium'
import type { RoomLayout } from './layouts'

export type { RoomLayout, RoomPoint, RoomForeground, RoomInteraction } from './layouts'

const frames = {
  boss: [harbor, 0, 0],
  service: [harbor, 1, 0],
  design: [harbor, 0, 1],
  quality: [harbor, 1, 1],
  production: [foundry, 0, 0],
  finance: [foundry, 1, 0],
  hr: [foundry, 0, 1],
  manager: [foundry, 1, 1],
  knowledge: [archive, 0, 0],
  discovery: [archive, 1, 0],
  maintenance: [archive, 0, 1],
  common: [archive, 1, 1],
  engine: [systems, 0, 0],
  project: [systems, 1, 0],
  equipment: [systems, 0, 1],
  tea: [systems, 1, 1],
  lobby: [atrium, 0, 0],
  wiring: [atrium, 1, 0],
  drawing: [atrium, 0, 1],
  delivery: [atrium, 1, 1]
} as const

export type RoomKey = keyof typeof frames
function isRoomKey(key: string): key is RoomKey {
  return Object.hasOwn(frames, key)
}

export const roomKeys = Object.keys(frames).filter(isRoomKey)
export type RoomArt = { url: string; columns: 2; rows: 2; col: number; row: number }

const layouts: Record<RoomKey, RoomLayout> = {
  ...harborRooms,
  ...foundryRooms,
  ...archiveRooms,
  ...systemsRooms,
  ...atriumRooms
}

function resolveRoom(key: string): RoomKey {
  return isRoomKey(key) ? key : 'common'
}

export function roomArt(key: string): RoomArt {
  const [url, col, row] = frames[resolveRoom(key)]
  return { url, columns: 2, rows: 2, col, row }
}

export function roomLayout(key: string): RoomLayout {
  return layouts[resolveRoom(key)]
}

export default roomArt
