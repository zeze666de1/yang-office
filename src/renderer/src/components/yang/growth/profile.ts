import type { Delivery } from '../../../../../shared/yang-deliveries'
import { examples, isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Company, OfficePerson } from '../company/roster'
import { canBanter } from '../life/stories'
import { fitsIdleProp, habitOf, spareHabit } from '../life/habits'
import type { Costume, useLifePreferences } from '../life/preferences'
import { feeling, flavor, temperament, workHabits } from './temperament'
import { officeOutfits, type Uniform } from './wardrobe'

export { avatarFor, costumeFor } from './wardrobe'

export type Edition = Pick<
  Delivery,
  'id' | 'filename' | 'room' | 'operation' | 'recorded' | 'adopted'
> & {
  craft: string
}
export type Experience = {
  id: string
  groupId: string
  name: string
  archived: boolean
  lead: boolean
  seated: boolean
  released: boolean
  files: Edition[]
}
type Colleague = Pick<OfficePerson, 'id' | 'name' | 'department'>
export type Partner = Colleague & { rooms: Experience[] }
export type Growth = OfficePerson & {
  temporary: boolean
  seated: boolean
  role: string
  avatar: number
  uniform?: Uniform
  accessory: NonNullable<Costume['accessory']>
  keepsake?: Edition
  habits?: ReturnType<typeof workHabits>['recurring']
  trait: string
  reason: string
  evidence?: { room: string; file?: string; label: string }[]
  mood: string
  aside: string
  interests: string[]
  createdAt?: number
  rooms: Experience[]
  partners: Partner[]
  files: Edition[]
  adopted: Edition[]
  deliveriesKnown: boolean
}

type Preferences = ReturnType<typeof useLifePreferences>
type Roster = Pick<Company, 'people' | 'bots' | 'groups' | 'directory' | 'state' | 'problem'>

export function badgeSpecialty(person: OfficePerson, purpose?: string) {
  const role = person.position === 'director' && examples.find(([id]) => person.departmentId === id)
  if (role) {
    return role[3].split('。')[0]
  }
  // Older SOUL introductions can start with private operating instructions.
  const duty = purpose?.split(/[。！？\n]/u, 1)[0].trim()
  return duty &&
    /^(?:我|本人)?(?:主要)?(?:负责|擅长|专注于|承担|从事|协助|专职)[\p{L}\p{N}、·（） -]{1,36}$/u.test(
      duty
    )
    ? duty
    : undefined
}

function craft(filename: string): string {
  const ext = filename.split('.').at(-1)?.toLowerCase()
  if (['jpg', 'jpeg', 'png', 'webp', 'svg', 'psd', 'gif', 'avif'].includes(ext ?? '')) {
    return '图稿'
  }
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext ?? '')) {
    return '演示稿'
  }
  if (['xls', 'xlsx', 'csv', 'tsv', 'ods'].includes(ext ?? '')) {
    return '表格'
  }
  if (['stl', 'obj', 'glb', 'blend', '3mf', 'step'].includes(ext ?? '')) {
    return '模型'
  }
  if (['mp4', 'mov', 'webm', 'mp3', 'wav', 'm4a'].includes(ext ?? '')) {
    return '影音'
  }
  if (['js', 'ts', 'py', 'html', 'tsx', 'css', 'jsx'].includes(ext ?? '')) {
    return '代码'
  }
  if (['docx', 'doc', 'md', 'txt', 'pdf', 'rtf', 'odt'].includes(ext ?? '')) {
    return '文稿'
  }
  return '文件'
}

export function growthMap(
  people: OfficePerson[],
  company: Roster,
  deliveries: readonly Delivery[] | null,
  preferences: Preferences,
  now: number,
  prompts: readonly { botId: string; kind: 'question' | 'approval' }[] = []
): ReadonlyMap<string, Growth> {
  const members = new Map(company.people.map((p) => [p.id, p]))
  const outfits = officeOutfits(company.people, company.bots, preferences)
  const bots = new Map(company.bots.map((bot) => [bot.id, bot]))
  const present = new Map(people.map((p) => [p.id, p]))
  const coworkers = new Map<string, Map<string, number>>()
  const byPerson = new Map<string, Edition[]>()
  const seen = new Set<string>()
  for (const row of deliveries ?? []) {
    if (!members.has(row.person) || seen.has(row.id)) {
      continue
    }
    seen.add(row.id)
    const { id, filename, room, operation, recorded, adopted } = row
    const editions = byPerson.get(row.person) ?? []
    editions.push({ id, filename, room, operation, recorded, adopted, craft: craft(filename) })
    byPerson.set(row.person, editions)
    const authors = coworkers.get(room) ?? new Map<string, number>()
    authors.set(row.person, Math.max(recorded, authors.get(row.person) ?? 0))
    coworkers.set(room, authors)
  }
  const places = company.groups
    .filter((group) => group.hostId === 'local')
    .flatMap((group) => {
      const project = projectOf(company.directory, group)
      const released = new Set(
        group.members.filter((m) => isReleased(project, group, m.botId)).map((m) => m.botId)
      )
      return [group, ...(group.threads ?? [])].map((room) => ({
        id: room.id,
        groupId: group.id,
        name: 'name' in room ? group.name : `${group.name} · ${room.title || '话题'}`,
        leadId: project.leadId,
        archived: !!project.archivedAt,
        members: new Set(room.members.map((m) => m.botId)),
        released
      }))
    })
  const result = new Map<string, Growth>()
  const spoken = new Set<string>()
  for (const p of company.people) {
    const bot = bots.get(p.id)
    const current = present.get(p.id)
    const offline = company.state !== 'ready'
    const requests = prompts.filter((item) => item.botId === p.id)
    const person: OfficePerson = {
      id: p.id,
      name: p.name,
      badgeNumber: p.badgeNumber,
      department: p.department,
      departmentId: p.profile.departmentId,
      employment: p.profile.employment,
      position: p.profile.position,
      projectIds: p.projectIds,
      status: offline ? 'unknown' : bot?.paused ? 'paused' : current?.status,
      bubble: offline
        ? undefined
        : (current?.bubble ??
          (requests.length
            ? requests.some((req) => req.kind === 'approval')
              ? '待授权'
              : '待答'
            : current?.followUpId
              ? '群里等你答'
              : undefined))
    }
    const files = (byPerson.get(p.id) ?? []).sort((a, b) => b.recorded - a.recorded)
    const adopted = files
      .filter((f) => f.adopted != null)
      .sort((a, b) => (b.adopted ?? 0) - (a.adopted ?? 0))
    const interests = [...new Set(adopted.map((f) => f.craft))]
    const { turns, recurring } = workHabits(adopted)
    const filesByRoom = new Map<string, Edition[]>()
    for (const file of files) {
      const sameRoom = filesByRoom.get(file.room) ?? []
      sameRoom.push(file)
      filesByRoom.set(file.room, sameRoom)
    }
    const partners = new Map<string, Partner>()
    let latestPeer: { id: string; at: number } | undefined
    const rooms: Experience[] = []
    for (const place of places) {
      const released = place.released.has(p.id)
      const seated = place.members.has(p.id) && !released
      const entries = filesByRoom.get(place.id) ?? []
      if (!place.members.has(p.id) && !entries.length) {
        continue
      }
      const room = {
        id: place.id,
        groupId: place.groupId,
        name: place.name,
        lead: seated && place.id === place.groupId && place.leadId === p.id,
        archived: place.archived,
        seated,
        released,
        files: entries
      }
      rooms.push(room)
      if (!entries.length) {
        continue
      }
      for (const [key, at] of coworkers.get(place.id) ?? []) {
        const other = members.get(key)
        if (key === p.id || !other) {
          continue
        }
        if (!preferences.muted.includes(key) && at > (latestPeer?.at ?? 0)) {
          latestPeer = { id: key, at }
        }
        const companion: Partner = partners.get(key) ?? {
          id: key,
          name: other.name,
          department: other.department,
          rooms: []
        }
        companion.rooms.push(room)
        partners.set(key, companion)
      }
    }
    rooms.sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        (b.files[0]?.recorded ?? 0) - (a.files[0]?.recorded ?? 0)
    )
    const friends = [...partners.values()].sort((a, b) => b.rooms.length - a.rooms.length)
    const costume = outfits.get(p.id)!
    const keepsake = costume?.keepsake ? adopted.find((f) => f.id === costume.keepsake) : undefined
    const accessory = costume?.accessory ?? 'none'
    let mood =
      !current && !p.seated && !offline
        ? '暂别工位'
        : feeling(person, adopted, files, now, latestPeer?.at)
    const prop = costume.uniform.parts?.prop
    if (!fitsIdleProp(mood, prop)) {
      mood = spareHabit(person, spoken, prop)?.[0] ?? '看云发呆'
    }
    const temporary = p.profile.employment === 'temporary'
    const character = temperament(person, turns, friends, rooms, files.length)
    let aside =
      current &&
      !prompts.length &&
      canBanter(person) &&
      !preferences.quiet &&
      !preferences.muted.includes(p.id)
        ? flavor(
            person,
            mood,
            interests,
            mood === '碰见搭档' && latestPeer
              ? partners.get(latestPeer.id)
              : friends.find((other) => !preferences.muted.includes(other.id)),
            character.trait
          )
        : ''
    if (aside && spoken.has(aside)) {
      const alternative = spareHabit(person, spoken, prop)
      if (alternative && habitOf(person, mood)) {
        mood = alternative[0]
      }
      aside = alternative?.[1] ?? ''
    }
    if (aside) {
      spoken.add(aside)
    }
    result.set(p.id, {
      ...person,
      temporary,
      seated: p.seated,
      mood,
      aside,
      createdAt: bot?.createdAt,
      role: company.problem
        ? '聘用待核'
        : temporary
          ? '临时小精灵'
          : p.profile.position === 'director'
            ? '部门负责人'
            : '正式员工',
      avatar: costume.avatar,
      uniform: costume.uniform,
      accessory: keepsake && accessory === 'none' ? 'star' : accessory,
      keepsake,
      ...character,
      habits: recurring,
      interests,
      rooms,
      partners: friends,
      files,
      adopted,
      deliveriesKnown: deliveries !== null
    })
  }
  return result
}
