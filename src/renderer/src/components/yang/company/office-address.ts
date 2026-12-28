import {
  botGroupDraftAudience,
  botGroupMentions,
  roomMentions
} from '../../../../../shared/bots/bot-group-mentions'
import { assignRequest } from '../../../../../shared/yang-company/dispatch'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import {
  cardOf,
  type Directory,
  type Member,
  type Project
} from '../../../../../shared/yang-company/directory'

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

function addressHead(text: string, names: readonly Member[]) {
  const prefix = text.match(address)?.[0] ?? ''
  const probe = `@${text.slice(prefix.length)}`
  const candidate = botGroupMentions(probe, names, [], officeMentionBoundary)[0]
  return { prefix, probe, candidate }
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
  const { prefix, probe, candidate } = addressHead(text, names)
  const explicit = prefix.includes('@') || prefix.includes('＠')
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
    throw new Error('工牌名有重名，请改用唯一的原名点名，或删去点名交给主责。')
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

type Brief = Pick<Project, 'brief' | 'briefRecipientId'>

// A stored name can be taken over by a different colleague while the draft is closed.
// Keep the wording intact. Null is an ambiguous address, undefined means no named person.
function namedRecipient(
  text: string,
  room: BotGroup,
  members: readonly Member[],
  directory: Directory
) {
  if (!text.trim()) {
    return undefined
  }
  try {
    const body = officeAddress(text, room, members, directory)
    const audience = botGroupDraftAudience(body, room, members)
    if (audience === 'invalid') {
      return null
    }
    return audience.addressed ? audience.ids[0] : undefined
  } catch {
    return null
  }
}

function addressSpelling(text: string, room: BotGroup, names: readonly Member[]) {
  const { probe, candidate } = addressHead(text, names)
  if (candidate?.match === 'member' || candidate?.match === 'ambiguous') {
    return probe.slice(1, candidate.end).toLocaleLowerCase()
  }
  const mentions = roomMentions(text, room, names, officeMentionBoundary)
  const inline = mentions.find((m) => m.match === 'member') ?? mentions[0]
  const token = (
    inline ? text.slice(inline.start + 1, inline.end) : probe.slice(1, candidate?.end)
  ).toLocaleLowerCase()
  // The old name may have disappeared from the roster, including in “小禾请核对”.
  if (inline?.match !== 'member') {
    for (let end = 1; end < token.length; end++) {
      if (officeMentionBoundary.test(token.slice(end))) {
        return token.slice(0, end)
      }
    }
  }
  return token
}

export function editedBrief(
  saved: Brief,
  brief: string,
  room: BotGroup,
  members: readonly Member[],
  directory: Directory
) {
  const id = namedRecipient(brief, room, members, directory)
  // Editing a quantity must not also transfer an old draft to a new namesake.
  if (saved.briefRecipientId !== undefined && id !== saved.briefRecipientId) {
    const names = officeNames(members, directory)
    const nameIn = (text: string) => addressSpelling(text.trim(), room, names)
    const previous = nameIn(saved.brief)
    if (
      previous &&
      previous === nameIn(brief) &&
      (saved.briefRecipientId !== null ||
        id === namedRecipient(saved.brief, room, members, directory))
    ) {
      return { brief, briefRecipientId: saved.briefRecipientId }
    }
  }
  return { brief, briefRecipientId: id }
}

export function rememberRecipients(
  project: Project,
  room: BotGroup,
  members: readonly Member[],
  directory: Directory
): Project {
  function remember<T extends Brief>(task: T) {
    if (task.briefRecipientId !== undefined) {
      return task
    }
    const id = namedRecipient(task.brief, room, members, directory)
    return id === undefined ? task : { ...task, briefRecipientId: id }
  }
  return { ...remember(project), topics: project.topics?.map(remember) }
}

export function beforeAliasChange(
  directory: Directory,
  rooms: readonly BotGroup[],
  members: readonly Member[],
  personId: string
) {
  const projects = directory.projects.map((project) => {
    const room = rooms.find((r) => r.id === project.groupId)
    return room?.members.some((m) => m.botId === personId)
      ? rememberRecipients(project, room, members, directory)
      : project
  })
  return { ...directory, projects }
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
    if (project.briefRecipientId !== undefined && project.briefRecipientId !== leadId) {
      return { problem: '旧稿中的点名已变化，请用原名重新点名，或删去点名交给项目主责。' }
    }
    const bot = bots.find((person) => person.id === leadId)
    const alias = bot && cardOf(directory, bot).alias
    return { leadId, recipient: alias ? `${alias}（${bot?.name}）` : bot?.name }
  } catch (err) {
    return { problem: err instanceof Error ? err.message : '请核对本次收件人。' }
  }
}
