import * as z from 'zod'
import type { Bot } from '../bot-types'
import type { BotGroup } from '../bots/bot-group'
import { isRuntimePathAbsolute } from '../file-access/cross-platform-path'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { examples } from './roles'

export { examples }

const distinct = (keys: string[]): boolean => new Set(keys).size === keys.length
export const normalized = (s: string): string => s.trim().normalize('NFKC').toLowerCase()

const label = lazyZodSchema(() =>
  z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[^\p{Cc}]+$/u)
)
export const registeredPath = lazyZodSchema(() =>
  z
    .string()
    .min(1)
    .max(32768)
    .refine((path) => isRuntimePathAbsolute(path) && !/[\p{Cc}\p{Zl}\p{Zp}`]/u.test(path))
)

export const DirectorySchema = lazyZodSchema(() => {
  const id = z.string().min(1).max(512)
  const department = z.strictObject({ id, name: label })
  const card = z.strictObject({
    botId: id,
    alias: z.union([z.literal(''), label]),
    departmentId: id.nullable(),
    position: z.enum(['director', 'member']),
    employment: z.enum(['regular', 'temporary'])
  })
  const task = {
    brief: z.string().trim().max(1200),
    // Only explicit addressees are fixed. Ordinary briefs follow the current project owner.
    briefRecipientId: id.nullable().optional(),
    due: z.string().trim().max(80),
    acceptance: z.string().trim().max(800)
  }
  const project = z.strictObject({
    groupId: id,
    projectId: id.optional(),
    projectSource: z.strictObject({ repoId: id, path: registeredPath }).optional(),
    title: label.optional(),
    kind: z.enum(['project', 'general', 'maintenance']).optional(),
    released: z
      .array(
        z.strictObject({
          botId: id,
          sessionId: id,
          handover: z.string().trim().min(1).max(800),
          at: z.number().int().positive(),
          restoredAt: z.number().int().positive().optional()
        })
      )
      .optional(),
    leadId: id.nullable(),
    ...task,
    topics: z.array(z.strictObject({ threadId: id, ...task })).optional(),
    handover: z.string().trim().max(2000),
    archivedAt: z.number().int().positive().nullable()
  })
  return z
    .strictObject({
      version: z.literal(1),
      departments: z.array(department),
      cards: z.array(card),
      projects: z.array(project)
    })
    .refine(
      (d) =>
        distinct(d.departments.map((row) => row.id)) &&
        distinct(d.departments.map((row) => normalized(row.name))) &&
        distinct(d.cards.map((row) => row.botId)) &&
        distinct(d.projects.map((row) => row.groupId)) &&
        d.cards.every(
          (c) => !c.departmentId || d.departments.some((dep) => dep.id === c.departmentId)
        ) &&
        d.projects.every(
          (p) =>
            (!p.projectSource || !!p.projectId) &&
            (!p.archivedAt || Boolean(p.handover)) &&
            distinct([p.groupId, ...(p.topics ?? []).map((t) => t.threadId)]) &&
            distinct((p.released ?? []).filter((s) => !s.restoredAt).map((seat) => seat.sessionId))
        )
    )
})
export type Directory = z.infer<typeof DirectorySchema>
export type Department = Directory['departments'][number]
export type Card = Directory['cards'][number]
export type Project = Directory['projects'][number]
export type ProjectLink = Pick<Project, 'projectId' | 'projectSource'>
export type Member = Pick<Bot, 'id' | 'name'>
export type Room = Pick<BotGroup, 'id' | 'members' | 'replyMode'>

export function emptyDirectory(): Directory {
  return {
    version: 1,
    departments: examples.map(([id, name]) => ({ id, name })),
    cards: [],
    projects: []
  }
}

export function cardOf(directory: Directory, bot: Member): Card {
  const saved = directory.cards.find((c) => c.botId === bot.id)
  if (saved) {
    return saved
  }
  const example = examples.find(([, , name]) => name === bot.name)
  return {
    botId: bot.id,
    alias: '',
    departmentId: directory.departments.find((d) => d.id === example?.[0])?.id ?? null,
    position: example ? 'director' : 'member',
    employment: 'regular'
  }
}

const emptyTask: Task = { brief: '', acceptance: '', due: '' }

export function projectOf(directory: Directory, room: Room): Project {
  const saved = directory.projects.find((p) => p.groupId === room.id)
  const leadId = saved?.leadId ?? (room.replyMode.kind === 'bot' ? room.replyMode.botId : null)
  return {
    ...emptyTask,
    handover: '',
    archivedAt: null,
    ...saved,
    groupId: room.id,
    leadId: room.members.some((m) => m.botId === leadId) ? leadId : null
  }
}

type Task = Pick<Project, 'brief' | 'briefRecipientId' | 'acceptance' | 'due'>

export function taskFor(project: Project, roomId: string): Task {
  const saved =
    roomId === project.groupId ? project : project.topics?.find((item) => item.threadId === roomId)
  const { brief, briefRecipientId, acceptance, due } = saved ?? emptyTask
  return { brief, briefRecipientId, acceptance, due }
}

export function changeProject(project: Project, roomId: string, values: Partial<Project>): Project {
  const rebind = 'projectId' in values && values.projectId !== project.projectId
  if (rebind && !('projectSource' in values)) {
    values = { ...values, projectSource: undefined }
  }
  if (values.brief !== undefined && !('briefRecipientId' in values)) {
    values = { ...values, briefRecipientId: undefined }
  }
  if (roomId === project.groupId) {
    return { ...project, ...values }
  }
  const { brief, briefRecipientId, acceptance, due, ...rest } = values
  if (brief === undefined && acceptance === undefined && due === undefined) {
    return { ...project, ...rest }
  }
  const saved = taskFor(project, roomId)
  const next = {
    threadId: roomId,
    brief: brief ?? saved.brief,
    briefRecipientId: brief === undefined ? saved.briefRecipientId : briefRecipientId,
    acceptance: acceptance ?? saved.acceptance,
    due: due ?? saved.due
  }
  const topics = (project.topics ?? []).filter((t) => t.threadId !== roomId)
  if (next.brief || next.acceptance || next.due) {
    topics.push(next)
  }
  return { ...project, ...rest, topics }
}

export function saveCard(directory: Directory, bots: readonly Member[], next: Card): Directory {
  if (!bots.some((b) => b.id === next.botId)) {
    throw new Error('员工目录已变化，请重新打开工牌。')
  }
  if (next.departmentId && !directory.departments.some((d) => d.id === next.departmentId)) {
    throw new Error('部门已调整，请重新选择。')
  }
  const alias = next.alias.trim()
  return {
    ...directory,
    cards: [...directory.cards.filter((c) => c.botId !== next.botId), { ...next, alias }]
  }
}

export function changeDepartment(directory: Directory, dep: Department, remove = false): Directory {
  const name = dep.name.trim()
  if (remove) {
    if (directory.cards.some((c) => c.departmentId === dep.id)) {
      throw new Error('请先将本部门员工调到其他部门。')
    }
    return { ...directory, departments: directory.departments.filter((d) => d.id !== dep.id) }
  }
  if (!label.safeParse(name).success) {
    throw new Error('请填写 1 至 48 字的部门名称。')
  }
  if (
    directory.departments.some((d) => d.id !== dep.id && normalized(d.name) === normalized(name))
  ) {
    throw new Error('已经有这个部门了。')
  }
  const departments = directory.departments.some((d) => d.id === dep.id)
    ? directory.departments.map((d) => (d.id === dep.id ? { ...dep, name } : d))
    : [...directory.departments, { ...dep, name }]
  return { ...directory, departments }
}

export function saveProject(directory: Directory, room: Room, next: Project): Directory {
  if (
    next.groupId !== room.id ||
    (next.leadId && !room.members.some((m) => m.botId === next.leadId))
  ) {
    throw new Error('当前主责不在这个项目群，请重新选择。')
  }
  if (next.archivedAt && !next.handover.trim()) {
    throw new Error('归档前请写下交付位置、决定或接手说明。')
  }
  if (next.leadId && isReleased(next, room, next.leadId)) {
    throw new Error('牵头人的工位已收回，请先恢复工位。')
  }
  return {
    ...directory,
    projects: [...directory.projects.filter((p) => p.groupId !== room.id), next]
  }
}

export function isReleased(project: Project, room: Room, botId: string): boolean {
  const seat = room.members.find((member) => member.botId === botId)
  return (
    project.groupId === room.id &&
    Boolean(
      seat &&
      project.released?.some(
        (r) => !r.restoredAt && r.botId === botId && r.sessionId === seat.sessionId
      )
    )
  )
}

export function changeSeat(
  project: Project,
  room: Room,
  card: Card,
  handover: string | null,
  at: number
): Project {
  const seat = room.members.find((member) => member.botId === card.botId)
  if (!seat || project.groupId !== room.id || project.archivedAt) {
    throw new Error('请打开这位同事仍在参与的群。')
  }
  const released = [...(project.released ?? [])]
  const active = released.findIndex(
    (r) => r.sessionId === seat.sessionId && r.botId === seat.botId && !r.restoredAt
  )
  if ((active !== -1) !== (handover === null)) {
    throw new Error('工位已变化，请刷新后核实。')
  }
  if (handover !== null) {
    if (card.employment !== 'temporary' || !handover.trim()) {
      throw new Error('收回临时工位前请写好交接。')
    }
    if (
      project.leadId === card.botId ||
      (room.replyMode.kind === 'bot' && room.replyMode.botId === card.botId)
    ) {
      throw new Error('请先交接牵头人，或在结项时归档。')
    }
    released.push({ botId: seat.botId, sessionId: seat.sessionId, at, handover: handover.trim() })
  } else {
    released[active] = { ...released[active], restoredAt: at }
  }
  return { ...project, released }
}

export function officeRoster(
  directory: Directory,
  bots: readonly Member[],
  groups: readonly Room[]
) {
  const departments = new Map(directory.departments.map((d) => [d.id, d.name]))
  const assigned = new Map<string, string[]>()
  for (const group of groups) {
    const project = projectOf(directory, group)
    if (project.archivedAt) {
      continue
    }
    for (const member of group.members) {
      if (isReleased(project, group, member.botId)) {
        continue
      }
      const ids = assigned.get(member.botId) ?? []
      ids.push(group.id)
      assigned.set(member.botId, ids)
    }
  }
  return bots.map((bot) => {
    const profile = cardOf(directory, bot)
    return {
      id: bot.id,
      name: profile.alias || bot.name,
      nativeName: bot.name,
      projectIds: assigned.get(bot.id) ?? [],
      profile,
      department: departments.get(profile.departmentId ?? '') ?? '待分配',
      seated: profile.employment === 'regular' || assigned.has(bot.id)
    }
  })
}
