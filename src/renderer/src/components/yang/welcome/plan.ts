import type { BotAgentSetup } from '@/components/bots/BotAgentLaunchPicker'
import { BotNameSchema, type Bot, type BotAgent } from '../../../../../shared/bot-types'
import { BOT_PURPOSE_MAX_LENGTH } from '../../../../../shared/bots/bot-proposal'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { BotCreateParams } from '../../../../../shared/rpc-contract/bots-params'
import {
  examples,
  normalized,
  officeRoster,
  type Department,
  type Directory
} from '../../../../../shared/yang-company/directory'

export const houseRules =
  '先看已有成果和可用工具，核对旧经验的适用条件，能沿用就沿用。条件没变，别重试失败的办法。现成做法不管用，沿原单联系负责人，说清卡在哪一步，有可行的改法就说怎么试。工位施工和接线先交总经理审批。需要验证改动时，总监可邀相关部门用副本试，把结果和限制回给原经办人。同事间直接接着上句说，有分歧就指着实物讲，可以开个小玩笑。短问短答，别复读工单或代人表态。需要别人做事时，真正在原群点名或交接，交给一位合适的人，带上项目位置，收到结果再收尾。只报有依据的进展。新件优先放指定目录，未指定时用原生会话目录 ORCA_CHAT_SCRATCH_DIR。核过文件再发 Markdown 绝对路径链接，写明改了什么，没核实的直说。只有老板能决定的事优先用原生提问卡，无法发卡时另起一行写【问你】和问题，可每行加一个【选项】。私聊留在私聊，涉及外发、付款、删除或改权限先核对授权。'

export type Staff = Pick<Bot, 'id' | 'name' | 'agent' | 'paused'>
export type Office = Pick<BotGroup, 'id' | 'name' | 'members' | 'replyMode'>
export type Register = {
  bots: readonly Staff[]
  directory: Directory
  people?: ReturnType<typeof officeRoster>
}
export type Role = (typeof examples)[number][0]
export type Picks = Partial<Record<Role, { skip?: boolean; botId?: string; agent?: BotAgent }>>
export type Single = { name: string; purpose: string; departmentId: string; temporary?: boolean }
export type Seat = {
  role: Role | 'single'
  temporary?: boolean
  name: string
  purpose: string
  department: Department
  setup: BotAgentSetup
  existing?: Staff
  problem?: string
}

export const initialPicks: Picks = { works: { skip: true } }
export const groupName = '总办群'

// Reset selection only. Keep deliberate assignments and per-role engines.
export function selectRoles(picks: Picks, preset: 'nine' | 'none'): Picks {
  return Object.fromEntries(
    examples.map(([role]) => [
      role,
      { ...picks[role], skip: preset === 'none' || !!initialPicks[role]?.skip }
    ])
  )
}

export function officeOptions(groups: readonly Office[], directory: Directory) {
  return groups.filter(
    (group) =>
      /^(杨氏集团[·•・-]?)?总办群$/.test(group.name.replace(/\s/g, '')) ||
      directory.projects.some(
        (p) => p.groupId === group.id && p.kind === 'general' && !p.archivedAt
      )
  )
}

function matches(reg: Register, name: string, deptId?: string) {
  return (reg.people ?? officeRoster(reg.directory, reg.bots, [])).filter(
    (p) =>
      [p.name, p.nativeName].some((text) => normalized(text) === normalized(name)) ||
      (deptId && p.profile.position === 'director' && p.profile.departmentId === deptId)
  )
}

export type TeamSeat = Seat & { role: Role }

export function previewTeam(reg: Register, picks: Picks, setup: BotAgentSetup): TeamSeat[] {
  return examples.map(([role, departmentName, name, purpose]) => {
    const pick = picks[role]
    const department = reg.directory.departments.find((d) => d.id === role) ??
      reg.directory.departments.find((d) => normalized(d.name) === normalized(departmentName)) ?? {
        id: role,
        name: departmentName
      }
    const options = matches(reg, name, department.id)
    const botId = pick?.botId ?? (options.length === 1 ? options[0].id : undefined)
    const existing = reg.bots.find((bot) => bot.id === botId)
    const problem =
      botId && !existing
        ? '已选员工不在名册，请重选。'
        : !botId && options.length > 1
          ? '匹配到多位员工，请指定一位。'
          : undefined
    return {
      role,
      department,
      name,
      purpose,
      existing,
      problem,
      setup: pick?.agent ? { agent: pick.agent } : setup
    }
  })
}

export function previewSingle(reg: Register, single: Single, setup: BotAgentSetup): Seat {
  const name = single.name.trim()
  const purpose = single.purpose.trim()
  const department = reg.directory.departments.find((d) => d.id === single.departmentId)
  const options = name ? matches(reg, name) : []
  const existing = options.length === 1 ? reg.bots.find((b) => b.id === options[0].id) : undefined
  const problem = !BotNameSchema.safeParse(name).success
    ? '请填一个 1 至 64 字的员工名。'
    : options.length > 1
      ? '名册有多位同名员工，请到人事处查看。'
      : !existing && !department
        ? '请先选一个部门。'
        : !existing && (!purpose || purpose.length > BOT_PURPOSE_MAX_LENGTH)
          ? '请写下这位员工的职责。'
          : undefined
  return {
    role: 'single',
    temporary: single.temporary,
    name,
    purpose,
    setup,
    existing,
    problem,
    department: department ?? { id: '', name: '' }
  }
}

export function checkSeats(
  seats: Seat[],
  ready: readonly BotAgent[],
  cardAgent?: BotAgent
): string | undefined {
  if (seats.length === 0) {
    return '至少勾一个岗位。'
  }
  const used = new Set<string>()
  for (const seat of seats) {
    if (seat.problem) {
      return `${seat.name || '新员工'} · ${seat.problem}`
    }
    if (seat.existing) {
      if (used.has(seat.existing.id)) {
        return `${seat.existing.name} 已在这份名单中，请换一位或取消重复岗位。`
      }
      used.add(seat.existing.id)
    } else if (
      !ready.includes(seat.setup.agent) &&
      !(
        cardAgent &&
        seat.role === 'single' &&
        seats.length === 1 &&
        !ready.length &&
        seat.setup.agent === cardAgent
      )
    ) {
      return `${seat.name} 需要一个本机可用的引擎。`
    }
  }
  return undefined
}

// Recheck the exact choice the owner saw. Never silently replace a missing person or
// switch a planned hire to a newly discovered owner between the preview and the click.
export function recheck(reg: Register, seat: Seat): Staff | undefined {
  if (seat.existing) {
    const current = reg.bots.find((b) => b.id === seat.existing?.id)
    if (!current || current.name !== seat.existing.name) {
      throw new Error('员工已变动，请核对名单再继续。')
    }
    return current
  }
  if (matches(reg, seat.name, seat.role === 'single' ? undefined : seat.department.id).length) {
    throw new Error('名册里刚多了一位匹配的同事，请核对名单再继续。')
  }
  const dept = reg.directory.departments.find((d) => d.id === seat.department.id)
  if (dept ? dept.name !== seat.department.name : seat.role === 'single') {
    throw new Error('部门有变动，请重新选择。')
  }
  return undefined
}

export function hireRequest(seat: Seat): BotCreateParams {
  // bots.create consumes takingOver before persistence. It suppresses the automatic
  // first turn. No workspace handoff or bots.takeOver call is involved.
  return {
    name: seat.name,
    ...seat.setup,
    takingOver: true,
    seed: { purpose: seat.purpose, does: houseRules }
  }
}
