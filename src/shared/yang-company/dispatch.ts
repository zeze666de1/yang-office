import type { BotGroup } from '../bots/bot-group'
import {
  botGroupAudience,
  botGroupDraftAudience,
  botGroupReplyDraft
} from '../bots/bot-group-mentions'
import { cardOf, isReleased, type Directory, type Member, type Project } from './directory'

export type RequestKind = 'work' | 'conflict' | 'repair' | 'structure'

export function isManager(directory: Directory, person: Member): boolean {
  const card = cardOf(directory, person)
  return card.departmentId === 'gm' && card.position === 'director' && card.employment === 'regular'
}

export function managerFor<T extends Member>(directory: Directory, members: readonly T[]) {
  const candidates = members.filter((person) => isManager(directory, person))
  return candidates.length === 1 ? candidates[0] : undefined
}

export function leadForGroup(directory: Directory, members: readonly Member[], project: Project) {
  if (project.kind === 'general' || project.kind === 'maintenance') {
    return managerFor(directory, members)?.id ?? null
  }
  return project.leadId
}

export function assignRequest(
  group: BotGroup,
  members: readonly (Member & { paused?: boolean })[],
  project: Project,
  peerId: string | null,
  directory: Directory,
  kind: RequestKind = 'work'
) {
  if (project.groupId !== group.id || project.archivedAt || group.remoteMembers?.length) {
    throw new Error('请在本机在办群内交办，跨主机请回原群。')
  }
  const team = group.members.map(({ botId }) => {
    const person = members.find((m) => m.id === botId)
    if (!person) {
      throw new Error('成员资料不全，请刷新原群。')
    }
    return person
  })
  const available = team.filter(
    (person) => !person.paused && !isReleased(project, group, person.id)
  )
  const question = project.brief.trim()
  if (!question) {
    throw new Error('请写下要办的事。')
  }
  const audience = botGroupDraftAudience(question, group, team)
  if (audience === 'invalid' || (audience.addressed && audience.ids.length !== 1)) {
    throw new Error('请用原群里的名字只点一人，其他人由牵头人联系。')
  }
  const manager = managerFor(directory, team)
  const owner = kind === 'work' ? leadForGroup(directory, team, project) : manager?.id
  const leadId = audience.addressed ? audience.ids[0] : owner
  if (kind !== 'work' && (!manager || leadId !== manager.id)) {
    throw new Error('请选有一位在岗总经理的群，由总经理统筹。')
  }
  const lead = available.find((person) => person.id === leadId)
  const peer = available.find((person) => person.id === peerId)
  if (!lead || (peerId && (!peer || peer.id === lead.id))) {
    throw new Error('请选群内在岗的牵头人，协作人须为另一位在岗同事。')
  }
  const leadCard = cardOf(directory, lead)
  const peerCard = peer && cardOf(directory, peer)
  const cross = peerCard && peerCard.departmentId !== leadCard.departmentId
  const direct = peerCard && !cross && leadCard.position === 'director' && leadCard.departmentId
  const departmentHead =
    peerCard?.departmentId &&
    peerCard.position === 'member' &&
    available.find((b) => {
      const p = cardOf(directory, b)
      return (
        p.position === 'director' &&
        p.departmentId === peerCard.departmentId &&
        p.employment === 'regular'
      )
    })
  const ask =
    peer &&
    (direct
      ? `你可授权本部门「${peer.name}」经办这件事，说明可用的材料、版本和范围。获授权后经办人可与搭档直接对接，结果交回给你。`
      : `请与「${peer.name}」协作。没有授权时请先联系${departmentHead ? `对方总监「${departmentHead.name}」` : '对方总监'}，授权仅限本单，不能转派或扩大范围。`)
  const seats = available
    .filter((b) => b.id !== lead.id)
    .map((b) => {
      const profile = cardOf(directory, b)
      const department = directory.departments.find((d) => d.id === profile.departmentId)
      return [
        b.name,
        department?.name,
        profile.position === 'director' ? '负责人' : '经办人',
        profile.employment === 'temporary' ? '临时' : ''
      ]
        .filter(Boolean)
        .join('·')
    })
  const routing =
    kind === 'work'
      ? '短问直接答。需要协作时由你牵头，先查可用经验和人选。跨部门由双方总监商定范围，授权经办人可直连。只在资源冲突时找总经理。'
      : kind === 'conflict'
        ? '请总经理协调资源冲突，明确唯一主笔和工序，将决定交回原经办人。'
        : `请总经理先研判并决定是否批准工务申请。批准后按本单范围分工，转交时带上原要求、已有成果和限制。本单授权改动时由设计处理图像和动作，工务处理逻辑与施工。具备试用条件后由使用部门回原入口试用并回传结果。${kind === 'structure' ? '本次疑似涉及底层结构，请先核实影响与可回退方案。' : ''}仅实质改变底层架构时暂停相关改造，带方案请本人决定。常规维修由你统筹。`
  const followUp =
    kind === 'repair'
      ? '如有待回复事项，请说明还在等谁确认什么。收齐后回本话题按本单要求交回结果。'
      : '收齐后回到这里，给我成品链接或说清卡在哪儿。'
  const body = [
    question,
    project.due.trim() && `交期为${project.due.trim()}。`,
    project.acceptance.trim() && `交付要求为${project.acceptance.trim()}`,
    routing,
    ask,
    seats.length && `可联系的群成员（按需选用）${seats.join('、')}。`,
    `分工时在群里点名或走交接，选一种就好。交代清楚项目位置和本单材料，同稿一人执笔。${followUp}`
  ]
    .filter(Boolean)
    .join('\n')
  const text = audience.addressed ? body : botGroupReplyDraft(lead.id, body, group, team)
  let targets: string[]
  try {
    targets = botGroupAudience(text, group, team)
  } catch {
    throw new Error('无法唯一识别点名，请核对原群名字。')
  }
  if (targets.length !== 1 || targets[0] !== lead.id) {
    throw new Error('内容可能唤醒其他人，请只点一位牵头人。')
  }
  return { text, leadId: lead.id }
}
