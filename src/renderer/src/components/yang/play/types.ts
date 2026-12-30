import type { Person } from '../scene/layout'
import type { Uniform } from '../growth/wardrobe'
import type { SpaceLayout } from '../space/types'
import type { OfficePerson } from '../company/roster'

export type Foot = readonly [x: number, y: number]
export type Zone = readonly [x: number, y: number, width: number, height: number]

export type PlayPerson = Person & {
  badgeNumber?: number
  departmentId?: OfficePerson['departmentId']
  avatar?: number
  uniform?: Uniform
  fairy?: boolean
  visitor?: boolean
  mood?: string
  trait?: string
  position?: OfficePerson['position']
  aside?: string
  accessory?: 'none' | 'star' | 'leaf' | 'moon' | 'crown'
  activity?: string
  equipment?: string
  handoff?: { kind: 'request' | 'delivery'; id: string }
  collaboration?: string
  stand?: Foot
  seatId?: string
  visit?: Foot
}

export type PlayItem = {
  id: string
  label: string
  kind: 'art' | 'file' | 'tool' | 'book' | 'project' | 'mail'
  image?: string
  stand?: Foot
  zone?: Zone
  anchor?: string
  count?: number
}

export type PlayRoomProps = {
  space?: SpaceLayout
  positionId?: string | null
  roomKey: string
  roomId?: string
  people: readonly PlayPerson[]
  items?: readonly PlayItem[]
  focus?: { personId?: string; itemId?: string; token: string | number }
  paused?: boolean
  quiet?: boolean
  rehearsal?: boolean
  returnToDepartment?: boolean
  onPerson: (id: string) => void
  onBubble: (id: string) => void
  onAction: (id: string) => void
  onExit: () => void
  onProfile?: (id: string) => void
}
