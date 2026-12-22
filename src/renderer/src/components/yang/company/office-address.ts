import {
  botGroupDraftAudience,
  botGroupMentions
} from '../../../../../shared/bots/bot-group-mentions'
import { assignRequest } from '../../../../../shared/yang-company/dispatch'
import type { Project } from '../../../../../shared/yang-company/directory'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { cardOf, type Directory, type Member } from '../../../../../shared/yang-company/directory'

export const officeMentionBoundary =
  /^(?:$|[\s,:;!?)，。：；！？、]|\.(?:\s|$)|(?:麻烦|请|帮我|帮忙|负责|牵头|检查|核对|处理|看一下|看看|来做|来处理|查一下))/
const address = /^(?:(?:请|麻烦|交给|安排|让|找)\s*)?[@＠]?/u

export function officeNames(members: readonly Member[], directory: Directory) {
  return members.flatMap((b) => {
    const alias = cardOf(directory, b).alias
    return alias && alias.toLocaleLowerCase() !== b.name.toLocaleLowerCase()
      ? [b, { id: b.id, name: alias }]
      : [b]
  })
}

export function officeAddress(
  input: string,
  room: BotGroup,
  members: readonly Member[],
  directory: Directory
) {
  const text = input.trim()
  const names = officeNames(members, directory)
  const check = (body: string) =>
    botGroupDraftAudience(body.replace(/[，。：；！？、]/gu, ' '), room, names)
  const prefix = text.match(address)?.[0] ?? ''
  const explicit = prefix.includes('@') || prefix.includes('＠')
  const probe = `@${text.slice(prefix.length)}`
  const candidate = botGroupMentions(probe, names, [], officeMentionBoundary)[0]
  if (
    !candidate ||
    candidate.start !== 0 ||
    candidate.match === 'none' ||
    candidate.match === 'everyone'
  ) {
    if (explicit) {
      throw new Error('没有找到这位群成员，请用原名或工牌名点一人。')
    }
    const inline = check(text)
    if (inline === 'invalid' || (inline.addressed && inline.ids.length !== 1)) {
      throw new Error('请只点名一个人。工牌重名可用群里的原名。')
    }
    if (!inline.addressed) {
      return text
    }
    const person = members.find((b) => b.id === inline.ids[0])
    if (!person) {
      throw new Error('未找到这位群成员。')
    }
    return `@${person.name} ${text}`
  }
  const rest = probe.slice(candidate.end)
  if (
    !explicit &&
    (!rest ||
      (!prefix &&
        !/^(?:[\s，,:：]|请|麻烦|帮我|帮忙|负责|牵头|来做|来处理|查一下|看看)/u.test(rest)))
  ) {
    return text
  }
  const member = members.find((b) => b.id === candidate.ids[0])
  if (candidate.match === 'ambiguous' || !member) {
    throw new Error('工牌名有重名，请从交付主责里选人，或用唯一的原名。')
  }
  if (!room.members.some((m) => m.botId === member.id)) {
    throw new Error('这位同事不在当前群，请先核对成员。')
  }
  const body = rest.replace(/^[\s，,:：]+/u, '').trim()
  if (!body) {
    throw new Error('请在名字后写下要交办的事。')
  }
  const addressed = `@${member.name} ${body}`
  const audience = check(addressed)
  if (
    audience === 'invalid' ||
    !audience.addressed ||
    audience.ids.length !== 1 ||
    audience.ids[0] !== member.id
  ) {
    throw new Error('请只点一位牵头人，其他人放在横向协作里。')
  }
  return addressed
}
export function previewAssignment(
  group: BotGroup,
  bots: readonly (Member & { paused?: boolean })[],
  directory: Directory,
  project: Project,
  peer: string | null
) {
  if (!project.brief.trim() || project.archivedAt) {
    return {}
  }
  try {
    const brief = officeAddress(project.brief, group, bots, directory)
    const { leadId } = assignRequest(group, bots, { ...project, brief }, peer, directory)
    const bot = bots.find((person) => person.id === leadId)
    const alias = bot && cardOf(directory, bot).alias
    return { leadId, recipient: alias ? `${alias}（${bot?.name}）` : bot?.name }
  } catch (err) {
    return { problem: err instanceof Error ? err.message : '请核对本次收件人。' }
  }
}
