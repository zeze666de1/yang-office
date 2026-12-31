import { botGroupRoom, findBotGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import {
  botGroupReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { groupHistory } from '../../../../../shared/yang-company/collaboration'
import {
  projectOf,
  type Directory,
  type ProjectLink
} from '../../../../../shared/yang-company/directory'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import { getProjectIdentityKey } from '../../../../../shared/project/host-setup/project-host-setup-projection'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { knowledgeRoom } from '../../../../../shared/yang-knowledge/room'
import type { Order } from '../company/native-group'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'

export type Seat = {
  personId: string
  group: BotGroup
  roomId: string
  threadId?: string
  name: string
  archived: boolean
}

type ResolveProject = (link: ProjectLink) => { binding: ProjectLink; paths: string[] } | undefined

// These aliases can only exclude a destination. They cannot grant access to another checkout.
function projectAliases(link: ProjectLink, resolve?: ResolveProject) {
  const keys = new Set<string>()
  const addPath = (path: string) => keys.add(`path/${normalizeRuntimePathForComparison(path)}`)
  const add = ({ projectId, projectSource }: ProjectLink) => {
    if (projectId) {
      keys.add(`id/${projectId}`)
    }
    if (projectSource) {
      keys.add(`id/${getProjectIdentityKey({ id: projectSource.repoId })}`)
      addPath(projectSource.path)
    }
  }
  add(link)
  if (resolve && link.projectId) {
    const pinned = link.projectSource
    const current =
      resolve(link) ??
      (pinned && resolve({ projectId: getProjectIdentityKey({ id: pinned.repoId }) }))
    if (current) {
      add(current.binding)
      current.paths.forEach(addPath)
    }
  }
  return keys
}

export function roomsFor(
  groups: readonly BotGroup[],
  directory: Directory,
  personId: string,
  source?: BotGroup,
  resolve?: ResolveProject
): Seat[] {
  if (source && (source.hostId !== 'local' || source.remoteMembers?.length)) {
    return []
  }
  const original = source && projectOf(directory, source)
  const excluded = original && projectAliases(original, resolve)
  return groups.flatMap((group) => {
    if (group.hostId !== 'local' || group.remoteMembers?.length) {
      return []
    }
    const project = projectOf(directory, group)
    if (
      original &&
      excluded &&
      (project.groupId === original.groupId ||
        !excluded.isDisjointFrom(projectAliases(project, resolve)))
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
  return lessonLabel(row, seat.roomId, seat.personId)
}

export function lessonLabel(row: Delivery, roomId: string, personId: string) {
  const key = englishTextHash(JSON.stringify([row.id, row.person, roomId, personId]))
  const teachingHere = row.person === personId && row.room === roomId
  return `【${teachingHere ? '讲做法' : '试一招'} ${key}】`
}

// Keep the original correlation tag for posted messages. Pending drafts also identify
// the adoption and session they were prepared for, without putting private ids in text.
export function pendingTag(row: Delivery, seat: Seat) {
  const { members } = botGroupRoom(seat.group, seat.threadId)
  const session = members.find((m) => m.botId === seat.personId)?.sessionId
  if (!session) {
    throw new Error('请核对收件人的原会话。')
  }
  const stamp = englishTextHash(JSON.stringify([row.id, row.adopted, session]))
  return `${lessonTag(row, seat).slice(0, -1)}·${stamp}】`
}

export const lessonMarker = /【(?:讲做法|试一招) [0-9a-f]{8}(?:·[0-9a-f]{8})?】/

// A posted trial used a session even when its source adoption was later withdrawn.
// Do not infer adoption from the request or treat a pasted marker as a new trial.
const practiceInstruction = '请你本人用本项目允许使用的副本独立试一招，不转交。'

export function isPracticeRequest(
  group: BotGroup,
  { post, turn, room }: SessionRow,
  deliveries: readonly Delivery[]
) {
  if (
    post.author.kind !== 'owner' ||
    post.automationRun ||
    turn.revoked ||
    group.id !== post.groupId ||
    room !== (post.threadId ?? post.groupId)
  ) {
    return false
  }
  const first = post.text.split('\n', 1)[0].trim()
  const marker = first.match(lessonMarker)?.[0]
  if (
    !marker?.startsWith('【试一招 ') ||
    first !== `@${turn.botName} ${marker} ${practiceInstruction}`
  ) {
    return false
  }
  const seat = room === group.id ? group : group.threads?.find((t) => t.id === room)
  const member = seat?.members.find((m) => m.sessionId === turn.sessionId)
  if (member ? member.botId !== turn.botId : !seat?.formerSessionIds?.includes(turn.sessionId)) {
    return false
  }
  return deliveries.some(
    (source) =>
      source.recorded <= post.createdAt &&
      !findBotGroupRoom([group], source.room) &&
      lessonLabel(source, room, turn.botId) === marker
  )
}

export function reflection(row: Delivery) {
  return [
    `聊聊你这版《${row.filename.replaceAll('@', '＠')}》（${row.id.slice(0, 8)}）吧。`,
    row.adopted == null ? '目前有留版，是否用上还没确认。' : '这版已经用上了。',
    '你更喜欢哪种做法？哪一步最别扭，换个项目你会怎么做？不同意原思路也请直说。',
    '只说你有依据的经历。值得长期保留的个人偏好可以记在你自己的原生记忆里，别记项目正文或私密材料。拿不准就先告诉我。'
  ].join('\n')
}

export function teaching(row: Delivery, seat: Seat, reference: string, question = '') {
  if (row.person !== seat.personId || row.room !== seat.roomId || !reference.trim()) {
    throw new Error('请回原话题核对本人和留版。')
  }
  const extra = question.trim().replaceAll('@', '＠')
  if (lessonMarker.test(extra)) {
    throw new Error('补问里已有带教标记，请只填写问题。')
  }
  return [
    `${lessonTag(row, seat)} 这一版${row.adopted == null ? '有留版，采用情况待核' : '已被采用'}。愿意把一招教给新同事吗？`,
    '请你本人独立说明，不转交、不外发。只读下方这份留版，先查原有做法。讲清适用条件、关键步骤、失败过的条件和验证办法。没有可复用的地方也请直说。',
    '另列一段可以分享的通用做法，去掉项目、客户、路径和私人信息，供核实后写回原知识库。只在本话题回复。',
    ...(extra ? [`补问 · ${extra}`] : []),
    reference
  ].join('\n')
}

export function checkTrialMaterial(row: Delivery, text: string) {
  const path = row.original?.replaceAll('\\', '/').toLowerCase()
  const material = text.replaceAll('\\', '/').toLowerCase()
  if (
    material.includes(`/office-deliveries/${row.id.toLowerCase()}/`) ||
    (path?.includes('/') && material.includes(path))
  ) {
    throw new Error('跨项目只带可分享的做法，请撤下原件链接，改用新项目的副本。')
  }
}

export function practice(
  row: Delivery,
  seat: Seat,
  subject: string,
  method: string,
  context: string
) {
  if (findBotGroupRoom([seat.group], row.room)) {
    throw new Error('请选另一个项目。')
  }
  if (!(method.trim() || context.trim())) {
    throw new Error('请写一条可分享的做法，或选用当前项目的原库资料。')
  }
  checkTrialMaterial(row, [subject, method, context].join('\n'))
  return [
    `${lessonTag(row, seat)} ${practiceInstruction}`,
    subject.trim() && `本次想试 ${subject.trim()}`,
    method.trim() && `可分享的做法和边界 ${method.trim()}`,
    '先对照原有办法和失败条件。条件没变化就别重试。材料不适用或有不同意见，请直接说明原因。',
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
          .map(
            (t) =>
              [t.operationId, { session: t.sessionId, sequence: m.sequence, postId: m.id }] as const
          )
      )
  )
  return groupHistory(data, seat.group, seat.threadId).flatMap((event) => {
    const post = posts.get(event.id)
    if (
      event.botId !== seat.personId ||
      event.turn.revoked ||
      post?.session !== event.turn.sessionId
    ) {
      return []
    }
    const files = deliveries.filter(
      (file) =>
        file.person === seat.personId &&
        file.room === seat.roomId &&
        (file.operation === event.id || file.operation.startsWith(`${event.id}#`))
    )
    return [{ ...event, files, sequence: post.sequence, postId: post.postId }]
  })
}
