import { avatarFor, outfitCount } from '../growth/wardrobe'
import { staffWalkArt } from '../expressions'
import { faceMannerFor } from '../expressions/face-styles'
import type { Figure } from '../expressions/rig'
import { crewArt, type CrewKind } from '../rooms/crew'
import { portrait, sheets } from '../scene/art'
import { canBanter, voice } from '../life/stories'
import { distance, type Floor } from './floor'
import type { Foot, PlayPerson } from './types'

export type Visitor = 'knock' | 'enter' | 'present' | 'leave'
export type Actor = {
  person?: PlayPerson
  avatar: number
  foot: Foot
  desk: Foot
  path: Foot[]
  flipped: boolean
  frame: number
  phase: number
  wait: number
  visitor?: Visitor
  sofa?: { id: string; visit: Foot }
  visitPose?: 'sit' | 'ready' | 'give' | 'rise'
  returning?: boolean
  since: number
  gesture?: 0 | 1 | 2
  partner?: Actor
  walking: number
}

export function makeActor(foot: Foot, person?: PlayPerson, order = 0): Actor {
  return {
    person,
    avatar: avatarOf(person),
    foot,
    desk: foot,
    path: [],
    flipped: foot[0] >= 50,
    frame: 0,
    since: 0,
    phase: order * 3.7,
    wait: 4 + ((order * 3.7) % 10),
    walking: 0
  }
}

export function avatarOf(person: PlayPerson | undefined, fallback?: number) {
  const n = person?.avatar
  return n != null && Number.isInteger(n) && n >= 0 && n < outfitCount
    ? n
    : (fallback ?? (person ? avatarFor(person) : 4))
}

export type StaffAppearance = Pick<
  PlayPerson,
  'avatar' | 'uniform' | 'accessory' | 'trait' | 'departmentId' | 'position'
> & {
  department?: string
  temporary?: boolean
}

export function staffAppearance(
  person: StaffAppearance & Pick<PlayPerson, 'department' | 'fairy'>,
  growth?: StaffAppearance
) {
  return {
    department: growth?.department ?? person.department,
    departmentId: growth?.departmentId ?? person.departmentId,
    position: growth?.position ?? person.position,
    trait: growth?.trait ?? person.trait,
    avatar: growth?.avatar ?? person.avatar,
    uniform: growth?.uniform ?? person.uniform,
    accessory: growth?.accessory ?? person.accessory,
    fairy: growth?.temporary ?? person.fairy
  }
}

export function actorFigure(actor?: Actor): Figure {
  const person = actor?.person
  return {
    id: person?.id ?? 'office-owner',
    avatar: person && actor ? actor.avatar : 13,
    parts: person?.uniform?.parts,
    role: person?.uniform?.role,
    maintenance: !!actor && crewKind(actor) === 'maintenance',
    manner: faceMannerFor(person?.trait, person?.department, person?.position),
    fitManner: person?.uniform?.fitManner,
    pin: person?.accessory
  }
}

export function canRest(person: PlayPerson) {
  return !person.stand && !person.handoff && canBanter(person)
}

export function aside(person: PlayPerson) {
  return !person.handoff && canBanter(person) ? (person.aside ?? voice(person)[1]).trim() : ''
}

export function spriteSize(actor: Actor) {
  const base = actor.person ? (actor.person.fairy ? 13 : 17.8) : 19.5
  return base * (0.84 + actor.foot[1] * 0.0026)
}

export function crewKind(actor: Actor): CrewKind | undefined {
  const p = actor.person
  if (!p) {
    return 'boss'
  }
  if (p.fairy) {
    return 'fairy'
  }
  if (p.uniform) {
    return p.uniform.maintenance ? 'maintenance' : undefined
  }
  if (
    p.departmentId === 'works' ||
    /工务|维修|修理|^works$|^maintenance$/i.test(p.department) ||
    p.id === 'works'
  ) {
    return 'maintenance'
  }
  return undefined
}

export function actorFrame(actor: Actor, time: number, quiet: boolean) {
  return actor.person?.fairy && !quiet ? Math.floor(time * 5) % 3 : actor.frame
}

export function flipped(actor: Actor, left = actor.flipped) {
  return left !== (!crewKind(actor) && actor.avatar === 4 && !actor.frame)
}

export function fallbackArt(actor: Actor, frame = 0) {
  const kind = crewKind(actor)
  const pose = kind ? crewArt(kind, frame) : staffWalkArt(actor.avatar, frame)
  if (pose) {
    const {
      url,
      rect: [x, y, w, h]
    } = pose
    const side = 1254
    return {
      backgroundImage: `url("${url}")`,
      backgroundSize: `${(side / w) * 100}% ${(side / h) * 100}%`,
      backgroundPosition: `${(x / (side - w)) * 100}% ${(y / (side - h)) * 100}%`
    }
  }
  return {
    ...portrait(actor.avatar),
    backgroundSize: '300% 300%',
    backgroundImage: `url("${sheets[frame]}")`
  }
}

export function move(
  actor: Actor,
  target: Foot,
  floor: Floor,
  others: Foot[] = [],
  strollGap?: number
) {
  actor.path = floor.route(actor.foot, target, others, strollGap, strollGap !== undefined)
  actor.walking = 0
}

export function stop(actor: Actor) {
  actor.path = []
  actor.walking = 0
  actor.frame = 0
}

export function finish(actor: Actor) {
  actor.foot = actor.path.at(-1) ?? actor.foot
  stop(actor)
}

// Keep Pixel Office's distance-based stepping when slow frames span several small turns.
export function step(actor: Actor, dt: number, speed: number) {
  let left = dt * speed
  while (actor.path.length && left > 0) {
    const target = actor.path[0]
    const dx = target[0] - actor.foot[0]
    const dy = target[1] - actor.foot[1]
    const length = distance(actor.foot, target)
    if (Math.abs(dx) > 0.1) {
      actor.flipped = dx < 0
    }
    actor.walking += Math.min(length, left)
    if (length <= left) {
      actor.foot = target
      actor.path.shift()
      left -= length
    } else {
      actor.foot = [actor.foot[0] + (dx * left) / length, actor.foot[1] + (dy * left) / length]
      left = 0
    }
  }
  actor.frame = actor.path.length ? 1 + (Math.floor(actor.walking / 5) % 2) : 0
}

export function readPosition(id: string, floor: Floor) {
  try {
    const raw = window.localStorage.getItem(`yang.office.feet.v1.${id}`)
    if (raw) {
      const value: unknown = JSON.parse(raw)
      if (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)) {
        const [x, y, dir] = value
        return { foot: floor.restore([x, y]), flipped: dir === -1 }
      }
    }
  } catch {
    // The scene is still playable when local storage is disabled.
  }
  return undefined
}

export function savePosition(id: string, actor: Actor) {
  try {
    window.localStorage.setItem(
      `yang.office.feet.v1.${id}`,
      JSON.stringify([...actor.foot, actor.flipped ? -1 : 1])
    )
  } catch {
    // Storage can be read-only in a temporary window.
  }
}
