import type { BotAgent } from '../../../../../shared/bot-types'
import {
  changeDepartment,
  projectOf,
  saveCard,
  saveProject,
  type Directory
} from '../../../../../shared/yang-company/directory'
import {
  checkSeats,
  groupName,
  hireRequest,
  officeOptions,
  recheck,
  type Office,
  type Register,
  type Seat,
  type Staff
} from './plan'

export type Order = {
  name: string
  seats: Seat[]
  ready: readonly BotAgent[]
  cardAgent?: BotAgent
  // false skips the room, null creates one, an id reuses that exact room.
  room: false | null | string
}

export type OpeningApi = {
  staff: (afterHire?: boolean) => Promise<Register>
  groups: () => Promise<readonly Office[]>
  hire: (params: ReturnType<typeof hireRequest>) => Promise<Staff>
  gather: (name: string, ids: string[]) => Promise<Office>
  directory: () => Directory
  save: (before: Directory, after: Directory) => void
  rename: (name: string) => void
}

export type Progress = {
  active?: string
  people: { name: string; id: string; hired: boolean }[]
  room?: { id: string; name: string; created: boolean; missing: string[] }
  done?: boolean
  cardAgent?: BotAgent
  problem?: string
}

export function checkOffice(
  groups: readonly Office[],
  directory: Directory,
  requested: Order['room']
) {
  if (requested === false) {
    return
  }
  const options = officeOptions(groups, directory)
  const room = options.find((g) => g.id === requested)
  if (requested === null && options.length === 0) {
    return
  }
  if (!room) {
    throw new Error('总办群有变化，请核对后再继续。')
  }
  if (directory.projects.some((p) => p.groupId === room.id && p.archivedAt)) {
    throw new Error('这个总办群已归档。请到项目里核对，或取消勾选总办群。')
  }
  return room
}

// Only confirmed native ids returned by this run can get a new card. In a retry,
// keep those ids until the matching card is saved. Never overwrite another editor.
export type Pending = {
  cards: Map<string, Pick<Seat, 'department' | 'role' | 'temporary'>>
  roomId?: string
}

function assignCard(api: OpeningApi, pending: Pending, bot: Staff, reg: Register) {
  const seat = pending.cards.get(bot.id)
  if (!seat) {
    return
  }
  const before = api.directory()
  if (!before.cards.some((c) => c.botId === bot.id)) {
    const department = before.departments.find((d) => d.id === seat.department.id)
    if (department && department.name !== seat.department.name) {
      throw new Error('部门已改名，请到人事处核对新员工的工牌。')
    }
    const directory = department ? before : changeDepartment(before, seat.department)
    api.save(
      before,
      saveCard(directory, reg.bots, {
        botId: bot.id,
        alias: '',
        departmentId: seat.department.id,
        position: seat.role === 'single' ? 'member' : 'director',
        employment: seat.role === 'single' && seat.temporary ? 'temporary' : 'regular'
      })
    )
  }
  pending.cards.delete(bot.id)
}

async function gather(
  api: OpeningApi,
  pending: Pending,
  requested: Order['room'],
  people: Progress['people']
) {
  if (requested === false) {
    return
  }
  const ids = people.map((p) => p.id)
  const existing = checkOffice(await api.groups(), api.directory(), requested)
  let room = existing
  if (!room) {
    const made = await api.gather(groupName, ids)
    pending.roomId = made.id
    room = (await api.groups()).find((g) => g.id === made.id)
    if (
      !room ||
      room.name !== groupName ||
      room.members.length !== ids.length ||
      !ids.every((id) => room?.members.some((member) => member.botId === id)) ||
      room.replyMode.kind !== 'bot' ||
      room.replyMode.botId !== ids[0]
    ) {
      throw new Error('总办群已经提交，尚未核实群成员和主责。请刷新核对。')
    }
  }
  const selected = room
  const before = api.directory()
  if (pending.roomId === selected.id) {
    if (!before.projects.some((p) => p.groupId === selected.id)) {
      api.save(
        before,
        saveProject(before, selected, { ...projectOf(before, selected), kind: 'general' })
      )
    }
    pending.roomId = undefined
  }
  const missing = people
    .filter((p) => !selected.members.some((m) => m.botId === p.id))
    .map((p) => p.name)
  return { id: selected.id, name: selected.name, created: !existing, missing }
}

export async function openOffice(
  api: OpeningApi,
  order: Order,
  pending: Pending,
  publish: (value: Progress) => void
): Promise<void> {
  const cardAgent = order.room === false ? order.cardAgent : undefined
  const issue = checkSeats(order.seats, order.ready, cardAgent)
  if (issue) {
    throw new Error(issue)
  }
  const name = order.name.trim()
  if (!name || name.length > 32 || /\p{Cc}/u.test(name)) {
    throw new Error('请填写 1 至 32 字的集团名。')
  }
  let people: Progress['people'] = []
  publish({ people, active: '核对本机名册' })
  let reg = await api.staff()
  for (const seat of order.seats) {
    recheck(reg, seat)
  }
  if (order.room !== false) {
    checkOffice(await api.groups(), api.directory(), order.room)
  }
  api.rename(name)
  for (const seat of order.seats) {
    publish({ people, active: seat.name })
    const current = recheck({ ...reg, directory: api.directory() }, seat)
    let bot = current
    if (!bot) {
      const created = await api.hire(hireRequest(seat))
      if (reg.bots.some((b) => b.id === created.id) || created.name !== seat.name) {
        throw new Error('创建回执和预期不一致，请核对名册。')
      }
      pending.cards.set(created.id, {
        department: seat.department,
        role: seat.role,
        temporary: seat.temporary
      })
      reg = await api.staff(true)
      bot = reg.bots.find((b) => b.id === created.id)
      if (!bot || bot.name !== seat.name || bot.agent !== seat.setup.agent) {
        throw new Error('已提交创建，暂未核实员工名和引擎。请刷新核对。')
      }
    }
    people = [...people, { name: bot.name, id: bot.id, hired: !current }]
    publish({ people, active: `核对工牌 · ${bot.name}` })
    assignCard(api, pending, bot, reg)
  }
  if (order.room !== false) {
    publish({ people, active: groupName })
  }
  const room = await gather(api, pending, order.room, people)
  publish({ people, room, done: true, ...(cardAgent && { cardAgent }) })
}
