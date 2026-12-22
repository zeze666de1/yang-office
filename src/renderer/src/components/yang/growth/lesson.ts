import { findBotGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import {
  botGroupReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { groupHistory } from '../../../../../shared/yang-company/collaboration'
import { projectOf, type Directory } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { knowledgeRoom } from '../../../../../shared/yang-knowledge/room'
import type { Order } from '../company/native-group'
import type { Company } from '../company/roster'

export type Seat = {
  personId: string
  group: BotGroup
  roomId: string
  threadId?: string
  name: string
  archived: boolean
}

export function roomsFor(
  groups: readonly BotGroup[],
  directory: Directory,
  personId: string,
  source?: BotGroup
): Seat[] {
  const original = source && projectOf(directory, source)
  return groups.flatMap((group) => {
    if (group.hostId !== 'local' || group.remoteMembers?.length) {
      return []
    }
    const project = projectOf(directory, group)
    if (
      original &&
      (project.groupId === original.groupId ||
        (original.projectId && project.projectId === original.projectId))
    ) {
      return []
    }
    return [group, ...(group.threads ?? [])].flatMap((room) => {
      const scope = knowledgeRoom([group], directory, { personId, projectId: room.id })
      if (!scope) {
        return []
      }
      return [
        {
          group,
          personId,
          roomId: room.id,
          threadId: scope.taskId,
          name: 'name' in room ? group.name : `${group.name} · ${room.title || '话题'}`,
          archived: !!project.archivedAt
        }
      ]
    })
  })
}

// Only an opaque correlation mark crosses projects. The source version, title, author,
// use note, path and private discussion stay in the original room.
export function lessonTag(row: Delivery, seat: Seat) {
  const key = englishTextHash(JSON.stringify([row.id, row.person, seat.roomId, seat.personId]))
  return `【${row.person === seat.personId ? '讲做法' : '试一招'} ${key}】`
}

export function reflection(row: Delivery) {
  return [
    `聊聊你这版《${row.filename.replaceAll('@', '＠')}》（${row.id.slice(0, 8)}）吧。`,
    row.adopted == null ? '目前有留版，是否用上还没确认。' : '这版已经用上了。',
    '你更喜欢哪种做法？哪一步最别扭，换个项目你会怎么做？不同意原思路也请直说。',
    '只说你有依据的经历。值得长期保留的个人偏好可以记在你自己的原生记忆里，别记项目正文或私密材料。拿不准就先告诉我。'
  ].join('\n')
}

export function teaching(row: Delivery, seat: Seat, reference: string) {
  if (row.person !== seat.personId || row.room !== seat.roomId || !reference.trim()) {
    throw new Error('请回原话题核对本人和留版。')
  }
  return [
    `${lessonTag(row, seat)} 这一版${row.adopted == null ? '有留版，采用情况待核' : '已被采用'}。愿意把一招教给新同事吗？`,
    '只读下方这份留版，先查原有做法。讲清适用条件、关键步骤、失败过的条件和验证办法。没有可复用的地方也请直说。',
    '另列一段可以分享的通用做法，去掉项目、客户、路径和私人信息，供核实后写回原知识库。只在本话题回复。',
    reference
  ].join('\n')
}

export function practice(
  row: Delivery,
  seat: Seat,
  subject: string,
  method: string,
  context: string
) {
  if (row.person === seat.personId || findBotGroupRoom([seat.group], row.room)) {
    throw new Error('请选另一位同事和另一个项目。')
  }
  if (!(method.trim() || context.trim())) {
    throw new Error('请写一条可分享的做法，或选用当前项目的原库资料。')
  }
  return [
    `${lessonTag(row, seat)} 请用本项目允许使用的副本试一招。`,
    subject.trim() && `本次想试 ${subject.trim()}`,
    method.trim() && `可分享的做法和边界 ${method.trim()}`,
    '先对照原有办法和失败条件。条件没变化就别重试，不能用或有不同意见也请直说。',
    '只试本次材料，不覆盖原件，不外发。回传样件或可复核的结果，说明省了哪一步、怎么核实、在哪些情况下不适用。没有省步骤就如实说。',
    context
  ]
    .filter(Boolean)
    .join('\n')
    .replaceAll('@', '＠')
}

export function lessonOrder(
  company: Pick<Company, 'state' | 'problem' | 'bots' | 'directory'>,
  seat: Seat,
  body: string
): Order {
  const { directory, bots } = company
  const { group, threadId, personId } = seat
  const project = projectOf(directory, group)
  if (
    company.state !== 'ready' ||
    company.problem ||
    project.archivedAt ||
    !bots.some((b) => b.id === personId && !b.paused) ||
    !roomsFor([group], directory, personId).some(
      (room) => room.roomId === seat.roomId && room.threadId === threadId
    )
  ) {
    throw new Error('请核对员工、在办群和话题席位。')
  }
  const brief = botGroupReplyDraft(personId, body, group, bots)
  if (botGroupSingleRecipient(brief, group, bots) !== personId) {
    throw new Error('无法唯一点名，请回群核对。')
  }
  return {
    room: group,
    directory,
    peer: null,
    kind: 'work',
    threadId,
    expectedLeadId: personId,
    project: { ...project, brief, acceptance: '', due: '' }
  }
}

export function lessonReceipts(
  data: BotGroupTranscript,
  seat: Seat,
  row: Delivery,
  deliveries: readonly Delivery[]
) {
  const tag = lessonTag(row, seat)
  const posts = new Map(
    data.messages
      .filter(
        (m) =>
          m.groupId === seat.group.id &&
          m.threadId === seat.threadId &&
          m.author.kind === 'owner' &&
          !m.automationRun &&
          m.text.split('\n', 1)[0].includes(tag)
      )
      .flatMap((m) =>
        m.turns
          .filter((t) => !t.revoked && t.botId === seat.personId)
          .map((t) => [t.operationId, t.sessionId] as const)
      )
  )
  return groupHistory(data, seat.group, seat.threadId).flatMap((event) => {
    if (
      event.botId !== seat.personId ||
      event.turn.revoked ||
      posts.get(event.id) !== event.turn.sessionId
    ) {
      return []
    }
    const files = deliveries.filter(
      (file) =>
        file.person === seat.personId &&
        file.room === seat.roomId &&
        (file.operation === event.id || file.operation.startsWith(`${event.id}#`))
    )
    return [{ ...event, files }]
  })
}
