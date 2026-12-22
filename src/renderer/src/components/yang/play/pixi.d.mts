import type { Room } from './room'
import type { ActionSheets } from './performance'

export function drawRoom(
  host: HTMLDivElement,
  room: Room,
  signal: AbortSignal,
  sheets: ActionSheets
): Promise<(() => void) | undefined>
