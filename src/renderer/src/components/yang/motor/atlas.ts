import roadster from '../../../../../../resources/yang/motor/roadster.png'
import helmet from '../../../../../../resources/yang/motor/helmet-ant.png'
import type { CrewRect } from '../rooms/crew'

const cuts = {
  bike: [3, 5, 650, 510],
  street: [661, 22, 485, 475],
  suit: [1154, 4, 488, 511],
  helmet: [2, 28, 1250, 1224]
} satisfies Record<string, CrewRect>

export type MotorPart = keyof typeof cuts

export function motorArt(part: MotorPart) {
  return part === 'helmet'
    ? { url: helmet, width: 1254, height: 1254, rect: cuts[part] }
    : { url: roadster, width: 1648, height: 520, rect: cuts[part] }
}

// Helmet on the rear seat, in local pixels of the bike cutout.
export const seatHelmet: CrewRect = [444, 32, 120, 117]
