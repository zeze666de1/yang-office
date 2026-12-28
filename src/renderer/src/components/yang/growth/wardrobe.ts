import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import type { Company, OfficePerson } from '../company/roster'
import type { GameArtName } from '../illustration'
import { roleOf } from '../life/habits'
import { voice } from '../life/stories'
import type { Costume, useLifePreferences } from '../life/preferences'
import type { Look } from '../expressions/catalogue'
import { faceMannerFor, type FaceManner } from '../expressions/face-styles'

type Preferences = Pick<ReturnType<typeof useLifePreferences>, 'costumes'>
type Colleague = OfficePerson & {
  nativeName?: string
  profile?: Pick<OfficePerson, 'employment' | 'departmentId' | 'position'>
}

export type Uniform = {
  parts?: Look
  fitManner?: FaceManner
  role?: number
  original?: number
  maintenance: boolean
  duty: GameArtName
  hue: number
}

export type Outfit = Costume & { avatar: number; uniform: Uniform }

// The first nine numbers belong to saved outfits. Never renumber them.
export const departmentLooks = [
  'ops',
  'design',
  'qa',
  'production',
  'gm',
  'hr',
  'km',
  'eng',
  'fin'
] as const
export const staffLooks = ['staffFolder', 'staffPen', 'staffPlans'] as const
export const outfitCount = departmentLooks.length + staffLooks.length
const staffSlots = staffLooks.map((_, i) => departmentLooks.length + i)
const officeSlots = [5, 2, 6, 4]

// Same department order as roleOf. Only the metal of a fairy changes colour.
const emblems: GameArtName[] = [
  'bell',
  'design',
  'audit',
  'build',
  'flag',
  'people',
  'book',
  'gear',
  'cost',
  'tool',
  'department'
]
const fairyHues = [0, 148, 267, 77, 201, 319, 116, 234]

export function costumeFor(preferences: Preferences, id: string) {
  return preferences.costumes?.[`local:${id}`]
}

function wearerOf(person: Colleague) {
  return {
    ...person,
    name: person.nativeName ?? person.name,
    departmentId: person.departmentId ?? person.profile?.departmentId
  }
}

function pick(seed: number, choices: number[], taken?: Set<number>) {
  for (let offset = 0; offset < choices.length; offset++) {
    const slot = choices[(seed + offset) % choices.length]
    if (!taken?.has(slot)) {
      taken?.add(slot)
      return slot
    }
  }
  return undefined
}

function defaultLook(person: Colleague, role: number, seed: number, taken?: Set<number>) {
  if ((person.position ?? person.profile?.position) !== 'member' && role <= 9) {
    return role === 9 ? 3 : role
  }
  // Extra seats borrow paper-and-book poses, never another department's tools or coins.
  return (
    pick(seed, staffSlots, taken) ??
    pick(
      seed,
      officeSlots.filter((slot) => slot !== role),
      taken
    ) ??
    staffSlots[seed % staffSlots.length]
  )
}

export function avatarFor(person: Colleague) {
  return defaultLook(
    person,
    roleOf(wearerOf(person)),
    Number.parseInt(englishTextHash(person.id), 16)
  )
}

// Resolve against all hires, never just the people visible on a floor or in a project.
export function officeOutfits(
  people: Company['people'],
  bots: Company['bots'],
  preferences: Preferences
) {
  const joined = new Map(bots.map((bot) => [bot.id, bot.createdAt]))
  const outfits = new Map<string, Outfit>()
  const used = new Map<string, Set<number>>()
  const wings = new Set<number>()
  const order = [...people].sort(
    (a, b) => (joined.get(a.id) ?? 0) - (joined.get(b.id) ?? 0) || a.id.localeCompare(b.id, 'en')
  )
  for (const person of order) {
    const { profile, id } = person
    const chosen = costumeFor(preferences, id)
    const wearer = wearerOf(person)
    const role = roleOf(wearer)
    // Different custom departments can share a room theme but have separate teams.
    const team = profile.departmentId ?? person.department
    const taken = used.get(team) ?? new Set<number>()
    used.set(team, taken)
    const seed = Number.parseInt(englishTextHash(id), 16)
    const defaultAvatar = defaultLook(person, role, seed, taken)
    const temporary = profile.employment === 'temporary'
    const hue = temporary ? (pick(seed, fairyHues, wings) ?? fairyHues[seed % fairyHues.length]) : 0
    outfits.set(id, {
      ...chosen,
      avatar: chosen?.avatar ?? defaultAvatar,
      uniform: {
        parts: chosen?.parts,
        // The original portrait stays put when a colleague takes the lead on a project.
        fitManner: faceMannerFor(voice(wearer)[0], person.department, profile.position),
        role,
        original: defaultAvatar,
        maintenance: role === 9 && profile.position === 'director' && chosen?.avatar == null,
        duty: emblems[role],
        hue
      }
    })
  }
  return outfits
}

export function fairyFilter(hue?: number) {
  return hue ? `hue-rotate(${hue}deg)` : undefined
}
