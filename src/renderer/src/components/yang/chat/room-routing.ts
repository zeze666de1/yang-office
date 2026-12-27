import type { Bot } from '../../../../../shared/bot-types'
import { botGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import {
  botGroupAudience,
  botGroupDraftAudience,
  botGroupQuotedReplyDraft,
  botGroupSingleRecipient,
  MENTION_END,
  roomMentions
} from '../../../../../shared/bots/bot-group-mentions'
import { leadForGroup, managerFor } from '../../../../../shared/yang-company/dispatch'
import { isReleased, projectOf, type Directory } from '../../../../../shared/yang-company/directory'
import { addressedGroupDraft, type RoomRouting } from '@/components/bots/bot-group-room-tools'
import type { OfficeRequest } from './inbox-store'
import { currentDirectory } from '../company/directory-store'
import { officeMentionBoundary, officeNames } from '../company/office-address'
import { withRoomSources } from './room-sources'
import { lessonOrigin } from '../growth/lesson-origin'

export function addressedAnswer(
  group: BotGroup,
  team: Parameters<typeof addressedGroupDraft>[1],
  request: Pick<OfficeRequest, 'botId' | 'sessionId' | 'groupId' | 'threadId'>,
  text: string
) {
  const room = botGroupRoom(group, request.threadId)
  if (
    group.id !== request.groupId ||
    !room.members.some((m) => m.botId === request.botId && m.sessionId === request.sessionId)
  ) {
    return null
  }
  const words = addressedGroupDraft(room, team, text, request.botId)
  return words && botGroupSingleRecipient(words, room, team) === request.botId ? words : null
}

export function officeRouting(
  directory: Directory,
  room: BotGroup,
  roomId: string,
  people: readonly Pick<Bot, 'id' | 'name' | 'hostId' | 'paused'>[]
): RoomRouting {
  const project = projectOf(directory, room)
  const team = people.filter(
    (p) => p.hostId === room.hostId && room.members.some((m) => m.botId === p.id)
  )
  const names = officeNames(team, directory)
  const originals = new Map(team.map((person) => [person.id, person.name]))
  const aliases = new Map(
    names.filter((p) => originals.get(p.id) !== p.name).map((p) => [p.id, p.name])
  )
  // Only rewrite spans the native room parser calls addresses. It protects file references,
  // code and quoted prose, and resolves the longest matching local or remote name.
  function normalize(group: BotGroup, text: string): string | null {
    if (!text.includes('@')) {
      return text
    }
    const mentions = roomMentions(text, group, names, officeMentionBoundary).filter(
      (m) => m.match !== 'none'
    )
    let result = ''
    let offset = 0
    for (const { start, end, ids, match } of mentions) {
      if (match === 'ambiguous') {
        return null
      }
      const name = match === 'member' ? originals.get(ids[0]) : undefined
      const token =
        name &&
        aliases.get(ids[0])?.toLocaleLowerCase() === text.slice(start + 1, end).toLocaleLowerCase()
          ? `@${name}`
          : text.slice(start, end)
      // Preserve the punctuation itself. The native host needs a separator before Chinese prose.
      const gap = MENTION_END.test(text.slice(end)) ? '' : ' '
      result += text.slice(offset, start) + token + gap
      offset = end
    }
    result += text.slice(offset)
    if (result !== text) {
      // The host reads native names. A quoted draft passes through the office again after
      // attachment staging. Neither pass may join a name and the next word into another name.
      for (const parsed of [
        roomMentions(result, group, team),
        roomMentions(result, group, names, officeMentionBoundary)
      ]) {
        const actual = parsed.filter((m) => m.match !== 'none')
        if (
          actual.length !== mentions.length ||
          actual.some((m, i) => m.match !== mentions[i].match || m.ids[0] !== mentions[i].ids[0])
        ) {
          return null
        }
      }
    }
    return result
  }
  const leadId =
    leadForGroup(directory, team, project) ??
    (room.replyMode.kind === 'mentions' ? managerFor(directory, team)?.id : undefined) ??
    (room.members.length === 1 &&
    !room.remoteMembers?.length &&
    project.kind !== 'general' &&
    project.kind !== 'maintenance'
      ? team[0]?.id
      : undefined)
  return {
    leadId,
    aliases,
    normalize,
    async prepare(group, text, live) {
      const lesson = lessonOrigin(roomId, text, true)
      if (project.archivedAt) {
        throw new Error('项目已归档，请先恢复项目再交办。')
      }
      const seats = botGroupRoom(room, roomId === room.id ? undefined : roomId).members
      if (
        group.id !== room.id ||
        room.hostId !== group.hostId ||
        room.revision !== group.revision ||
        seats.length !== group.members.length ||
        seats.some(
          (seat) =>
            !group.members.some((m) => m.botId === seat.botId && m.sessionId === seat.sessionId)
        ) ||
        currentDirectory() !== directory
      ) {
        throw new Error('群成员或主责已变化，请核对后再发。')
      }
      const resolved = normalize(group, text)
      if (resolved === null) {
        throw new Error('工牌名或原名有歧义，请用群里唯一的名字点名。')
      }
      const audience = botGroupDraftAudience(resolved, group, team)
      if (audience === 'invalid') {
        throw new Error('请核对群里点名的同事。')
      }
      const route = !audience.addressed && leadId
      const addressed = route ? botGroupQuotedReplyDraft(route, resolved, group, team) : resolved
      if (addressed === null) {
        throw new Error('未能唯一确定牵头人，请在群里点名。')
      }
      const targets = botGroupAudience(addressed, group, team)
      if (
        !targets.length ||
        (!audience.addressed && targets.length !== 1) ||
        (route && targets[0] !== route)
      ) {
        throw new Error('请先点名一位同事，或在项目里指定牵头人。')
      }
      if (
        targets.some((id) => team.find((p) => p.id === id)?.paused || isReleased(project, room, id))
      ) {
        throw new Error('经办人已暂停或离开项目，请换一位同事。')
      }
      if (
        targets.length !== 1 ||
        !team.some((p) => p.id === targets[0]) ||
        group.remoteMembers?.length
      ) {
        if (lesson) {
          throw new Error('请只点名这份带教草稿原来选定的同事。')
        }
        return addressed
      }
      // In-flight corrections should reach the same turn immediately, even if a library is offline.
      const seat = seats.find((member) => member.botId === targets[0])
      if (
        lesson &&
        (seat?.botId !== lesson.personId ||
          seat.sessionId !== lesson.sessionId ||
          group.id !== lesson.groupId ||
          !audience.addressed)
      ) {
        throw new Error('原带教席位已变化，请回工牌重新核对。')
      }
      if (!seat || (!lesson && live?.sessions.get(seat.sessionId)?.isWorking)) {
        return addressed
      }
      const taskId = roomId === group.id ? undefined : roomId
      const previous = live?.messages.findLast(
        (post) =>
          post.groupId === group.id &&
          post.threadId === taskId &&
          post.author.kind === 'owner' &&
          post.turns.some(
            (turn) => turn.sessionId === seat.sessionId && !turn.revoked && !turn.error
          )
      )
      return withRoomSources({
        group,
        team,
        personId: targets[0],
        lesson,
        addressed,
        directory,
        taskId,
        intent: text,
        previousText: previous?.text
      })
    }
  }
}
