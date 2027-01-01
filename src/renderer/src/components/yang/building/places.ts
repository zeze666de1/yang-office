import type { Company, OfficePerson } from '../company/roster'
import { identity } from '../scene/layout'
import { roomLayout } from '../rooms/catalog'
import type { CompanyEntry } from '../company'
import type { KnowledgeBookmark } from '../../../../../shared/yang-knowledge'
import type { Space, SpaceLayout } from '../space/types'
import { expandRooms } from '../space/rooms'

export type Desk =
  | 'chat'
  | 'company'
  | 'growth'
  | 'knowledge'
  | 'history'
  | 'engines'
  | 'ledger'
  | 'delivery'
  | 'gallery'
  | 'gear'
  | 'discovery'
  | 'wiring'
  | 'life'
  | 'bench'
  | 'welcome'
export type Action =
  | Desk
  | 'access'
  | 'projects'
  | 'people'
  | 'maintenance'
  | 'elevator'
  | 'phone'
  | 'letters'
  | 'call'
  | 'brief'
  | 'art'
  | 'group'
  | 'work'
  | 'tour'
export type Place = {
  id: string
  key: string
  title: string
  note: string
  level: string
  action: Action
  departmentId?: string
  projectId?: string
  seats: string[]
  /** An interior door, never an extra room or seat on the lift. */
  parent?: Place
}
export type Destination = {
  desk?: Desk
  personId?: string
  projectId?: string
  projectFiles?: boolean
  direct?: boolean
  itemId?: string
  bookmark?: Pick<KnowledgeBookmark, 'id' | 'sourceId' | 'taskId'> & { profile: string }
  entry?: CompanyEntry
  subject?: string
  repairSite?: CompanyEntry['repairSite']
}
export type Navigate = (action: Action, target?: Destination) => void

// A template anchor selects the action. Only the actual piece identifies the repair site.
export function repairSiteOf(
  layout?: SpaceLayout,
  instanceId?: string
): CompanyEntry['repairSite'] {
  const piece = layout?.plan.pieces.find((item) => item.instanceId === instanceId)
  if (!layout || !piece) {
    return
  }
  return {
    roomId: layout.plan.id,
    roomKey: layout.plan.key,
    instanceId: piece.instanceId,
    kindId: piece.kindId,
    version: String(layout.revision)
  }
}

type Spec = readonly [
  title: string,
  note: string,
  level: string,
  action: Action,
  ...others: Action[]
]
const rooms: Record<string, Spec> = {
  boss: ['我的办公室', '收信 · 见人 · 看成果', '顶楼', 'phone', 'gallery', 'call', 'elevator'],
  lobby: ['大堂', '迎新 · 等电梯', '一楼', 'elevator', 'call', 'projects', 'life'],
  manager: [
    '安排办',
    '沙盘上分活，难事在这儿碰头',
    '三楼',
    'projects',
    'group',
    'maintenance',
    'elevator'
  ],
  hr: ['摇人办', '工牌、转正和新工位', '三楼', 'people', 'call', 'growth', 'people'],
  service: [
    '待客厅',
    '敲铃，拿今天的任务走一遍',
    '一楼',
    'bench',
    'delivery',
    'projects',
    'knowledge'
  ],
  design: ['设计部', '开灯箱，比比两版差在哪', '二楼', 'gallery', 'knowledge', 'art', 'art'],
  quality: ['找茬部', '把两份材料摊开对照', '二楼', 'bench', 'gallery', 'brief', 'knowledge'],
  production: ['打样间', '量样件，记下要试的地方', '二楼', 'bench', 'brief', 'delivery', 'gear'],
  finance: [
    '算账房',
    '翻用量，看看哪一稿真用上了',
    '三楼',
    'ledger',
    'gallery',
    'delivery',
    'ledger'
  ],
  discovery: ['捡宝台', '今天又捡到什么好东西', '顶楼', 'discovery', 'gear', 'gear', 'discovery'],
  knowledge: [
    '档案室',
    '找原文，把书签夹回项目',
    '三楼',
    'knowledge',
    'knowledge',
    'knowledge',
    'projects'
  ],
  maintenance: [
    '工务间',
    '报个修，找对人搭把手',
    '一楼',
    'maintenance',
    'maintenance',
    'gear',
    'brief'
  ],
  common: ['工位区', '找同事，叫人一起干活', '三楼', 'group', 'call', 'life'],
  tea: ['茶水间', '听听最近的小道消息', '一楼', 'life', 'growth', 'call', 'life'],
  project: [
    '项目大厅',
    '挑一件事，去现场',
    '一楼',
    'projects',
    'delivery',
    'group',
    'projects',
    'elevator'
  ],
  engine: ['机房', '挑员工，看模型和推理强度', '地下', 'engines', 'growth', 'engines', 'ledger'],
  equipment: ['装备间', '试技能、选插件套件', '地下', 'gear', 'gear', 'gear', 'discovery'],
  wiring: ['接线间', '接入应用、设置主机 MCP', '地下', 'wiring', 'wiring', 'wiring', 'wiring'],
  drawing: ['制图室', '带参考图来，画一张或改一版', '二楼', 'art', 'art', 'gallery', 'delivery'],
  delivery: ['成品柜', '留版、取件和实际采用', '一楼', 'delivery', 'gallery', 'gallery', 'letters']
}
const defaults: Record<string, string> = {
  gm: 'manager',
  hr: 'hr',
  ops: 'service',
  design: 'design',
  qa: 'quality',
  production: 'production',
  fin: 'finance',
  eng: 'discovery',
  km: 'knowledge',
  works: 'maintenance'
}
const named = [
  'service',
  'design',
  'quality',
  'production',
  'manager',
  'hr',
  'knowledge',
  'discovery',
  'finance'
]
export const levels = ['顶楼', '三楼', '二楼', '一楼', '地下', '项目']
function space(key: string, id = key, seats: string[] = []): Place {
  const [title, note, level, action] = rooms[key] ?? rooms.common
  return { id, key, title, note, level, action, seats }
}
export function projectRoomId(groupId: string): string {
  return `site/${groupId}`
}
export function spaces(company: Company, people: OfficePerson[], expansion?: Space): Place[] {
  const { directory, groups } = company
  // Pending messages can keep a departed colleague in the phone directory.
  // Only the native roster may grant that colleague a physical seat.
  const released = new Set(company.people.filter((p) => p.seated === false).map((p) => p.id))
  const present = people.filter((p) => !released.has(p.id))
  const seated = new Set(present.map((p) => p.id))
  const result = [
    'boss',
    'lobby',
    'project',
    'delivery',
    'tea',
    'drawing',
    'equipment',
    'engine',
    'wiring'
  ].map((k) => space(k))
  const grouped = new Set<string>()
  for (const dep of directory.departments) {
    const aliases = company.people.filter(
      (p) => p.profile.departmentId === dep.id && seated.has(p.id)
    )
    aliases.sort(
      (a, b) =>
        Number(b.profile.position === 'director') - Number(a.profile.position === 'director')
    )
    const ids = aliases.map((p) => p.id)
    for (const id of ids) {
      grouped.add(id)
    }
    const i = identity({ id: '', name: '', department: dep.name })
    const roomId = `dept/${dep.id}`
    // Name heuristics choose the initial theme. Renaming must not mix two sets of walls and doors.
    const saved = expansion?.rooms.find((room) => room.id === roomId)
    const key = saved?.key ?? defaults[dep.id] ?? named[i] ?? 'common'
    const place = space(key, roomId, ids)
    place.departmentId = dep.id
    if (!defaults[dep.id]) {
      place.title = dep.name
    }
    if (!dep.name.includes(place.title)) {
      place.note = `${dep.name} · ${place.note}`
    }
    result.push(place)
  }
  const unassigned = present.filter((p) => !grouped.has(p.id)).map((p) => p.id)
  if (unassigned.length) {
    result.push(space('common', 'unassigned', unassigned))
  }
  const archived = new Set(directory.projects.filter((p) => p.archivedAt).map((p) => p.groupId))
  for (const group of groups) {
    if (archived.has(group.id)) {
      continue
    }
    const ids = group.members
      .map((m) => m.botId)
      .filter((id) => {
        const assigned = people.find((p) => p.id === id)?.projectIds
        return seated.has(id) && (!assigned || assigned.includes(group.id))
      })
    const project = directory.projects.find((p) => p.groupId === group.id)
    result.push({
      ...space('project', projectRoomId(group.id), ids),
      projectId: group.id,
      level: '项目',
      title: project?.title || group.name,
      note: project?.brief || `现场 · ${ids.length} 位同事`,
      action: 'group'
    })
  }
  return expansion ? expandRooms(result, expansion, present, space) : result
}
export function onObject(place: Place, id: string): Action {
  const index = roomLayout(place.key).interactions.findIndex((i) => i.id === id)
  if (index < 1) {
    return place.action
  }
  const room = rooms[place.key]
  if (!room) {
    return place.action
  }
  const [, , , ...actions] = room
  return actions[index] ?? place.action
}
export function departmentFor(places: Place[], personId: string) {
  return places.find((r) => !r.projectId && r.seats.includes(personId))
}
export const deskNames: Record<Desk, string> = {
  chat: '聊两句',
  company: '组队开工',
  growth: '工牌册',
  knowledge: '翻档案',
  history: '旧日来信',
  engines: '换引擎',
  ledger: '算账房',
  delivery: '来拿成品',
  gallery: '翻稿灯箱',
  gear: '装备间',
  discovery: '捡宝台',
  wiring: '接线间',
  life: '茶水间',
  bench: '工作桌',
  welcome: '开张啦'
}
