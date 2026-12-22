import { readHostBots } from '@/lib/bot-catalog'
import { readBotHostState } from '@/lib/bot-catalog-snapshot'
import { readBotGroupsForOpen, refreshBotHostGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { callBotRpc } from '@/lib/bot-hosts'
import { recordedPost } from '../chat/room-receipts'
import { withRoomSources } from '../chat/room-sources'
import {
  BotGroupSend,
  type BotGroup,
  type BotGroupMessage
} from '../../../../../shared/bots/bot-group'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  assignRequest,
  leadForGroup,
  type RequestKind
} from '../../../../../shared/yang-company/dispatch'
import {
  projectOf,
  type Project,
  type Directory
} from '../../../../../shared/yang-company/directory'
import { currentDirectory } from './directory-store'
import { officeAddress } from './office-address'

export async function checkRoom(room: BotGroup, before: Directory, signal: AbortSignal) {
  const loaded = await readBotGroupsForOpen(room.hostId, signal)
  signal.throwIfAborted()
  const group = loaded?.find((g) => g.hostId === room.hostId && g.id === room.id)
  if (
    room.hostId !== 'local' ||
    !group ||
    group.revision !== room.revision ||
    readBotHostState(room.hostId) !== 'live' ||
    group.remoteMembers?.length ||
    group.members.length !== room.members.length ||
    room.members.some(
      (seat) => !group.members.some((m) => m.botId === seat.botId && m.sessionId === seat.sessionId)
    )
  ) {
    throw new Error('无法核实原群和成员版本，请刷新后再办。')
  }
  if (before !== currentDirectory()) {
    throw new Error('组织资料已更改，请重新打开后核对。')
  }
  const members = readHostBots(room.hostId).filter((b) =>
    group.members.some((m) => m.botId === b.id)
  )
  if (members.length !== group.members.length) {
    throw new Error('名册尚未读全，请刷新。')
  }
  return { group, members }
}

export async function bindLead(
  room: BotGroup,
  project: Project,
  directory: Directory,
  signal: AbortSignal
) {
  const { group, members } = await checkRoom(room, directory, signal)
  const leadId = leadForGroup(directory, members, project)
  if (!leadId || leadId !== project.leadId || !members.some((b) => b.id === leadId && !b.paused)) {
    throw new Error('牵头人已变化或暂停，请重新选择。')
  }
  if (group.replyMode.kind === 'bot' && group.replyMode.botId === leadId) {
    return group
  }
  const { group: saved } = await callBotGroupRpc<{ group: BotGroup }>(group, 'bots.groups.update', {
    groupId: group.id,
    revision: group.revision,
    replyMode: { kind: 'bot', botId: leadId }
  })
  void refreshBotHostGroups(group.hostId).catch(() => undefined)
  if (saved.id !== group.id || saved.replyMode.kind !== 'bot' || saved.replyMode.botId !== leadId) {
    throw new Error('未能核实原群默认回复人，请回群确认。')
  }
  return saved
}

export async function addThread(room: BotGroup, directory: Directory, signal: AbortSignal) {
  const { group } = await checkRoom(room, directory, signal)
  const { group: saved, threadId } = await callBotGroupRpc<{ group: BotGroup; threadId: string }>(
    group,
    'bots.groups.newThread',
    { groupId: group.id }
  )
  await refreshBotHostGroups(group.hostId)
  if (saved.id !== group.id || !saved.threads?.some((t) => t.id === threadId)) {
    throw new Error('话题尚未核实，请查原群。')
  }
  return threadId
}

export type Order = {
  room: BotGroup
  directory: Directory
  project: Project
  peer: string | null
  threadId?: string
  kind: RequestKind
  expectedLeadId?: string
}

export async function prepareOrder(order: Order, signal: AbortSignal) {
  const { room, directory, project, peer, kind, threadId } = order
  const { group, members } = await checkRoom(room, directory, signal)
  const thread = threadId && group.threads?.find((t) => t.id === threadId)
  if (threadId && !thread) {
    throw new Error('未找到原话题，未转发到主群。')
  }
  if (projectOf(directory, group).archivedAt) {
    throw new Error('该项目已归档。')
  }
  const work =
    kind === 'work'
      ? {
          ...project,
          brief: officeAddress(project.brief, group, readHostBots(group.hostId), directory)
        }
      : project
  const { text, leadId } = assignRequest(group, members, work, peer, directory, kind)
  if (order.expectedLeadId && leadId !== order.expectedLeadId) {
    throw new Error('收件人已变化，请核对本次牵头人。')
  }
  const seat = (thread || group).members.find((m) => m.botId === leadId)
  if (!seat || (peer && !(thread || group).members.some((m) => m.botId === peer))) {
    throw new Error('话题成员已变化，请回原群核实。')
  }
  return { group, seat, text, members }
}

// Reuse Orca's idempotency key for a manual retry while acknowledgement is uncertain.
const unconfirmed = new Map<string, string>()

export async function postOrder(order: Order, signal: AbortSignal) {
  const { group, seat, text, members } = await prepareOrder(order, signal)
  const { threadId } = order
  const groupId = group.id
  const key = JSON.stringify([groupId, threadId, seat.sessionId, text])
  const messageId = unconfirmed.get(key) ?? createNonSecureContextUuid()
  const body = await withRoomSources({
    group,
    team: members,
    personId: seat.botId,
    addressed: text,
    directory: order.directory,
    projectId: order.project.projectId ?? null,
    taskId: threadId,
    intent: order.project.brief,
    signal
  })
  const post = BotGroupSend.parse({
    groupId,
    threadId,
    messageId,
    revision: group.revision,
    text: body,
    followUps: 'queue'
  })
  signal.throwIfAborted()
  if (currentDirectory() !== order.directory) {
    throw new Error('资料已更新，请核对后再发。')
  }
  unconfirmed.set(key, messageId)
  const oldest = unconfirmed.keys().next()
  if (unconfirmed.size > 16 && !oldest.done) {
    unconfirmed.delete(oldest.value)
  }
  let receipt: BotGroupMessage | undefined
  try {
    const sent = await callBotRpc<{ message: BotGroupMessage }>(group, 'bots.groups.send', post)
    receipt = recordedPost([sent.message], groupId, threadId, messageId)
  } catch {
    // A missing acknowledgement can still mean the host accepted the post.
  }
  if (!receipt) {
    const page = await callBotGroupRpc<BotGroupTranscript>(group, 'bots.groups.read', {
      groupId,
      threadId
    }).catch(() => undefined)
    receipt = page && recordedPost(page.messages, groupId, threadId, messageId)
  }
  if (!receipt) {
    throw new Error('暂未查到投递回执，请先查看原话题，未自动重发。')
  }
  const turn = receipt.turns.find((t) => t.botId === seat.botId && t.sessionId === seat.sessionId)
  if (!turn || turn.error || turn.revoked) {
    throw new Error('原话题已有记录，未确认接手，请回群查看，勿重复交办。')
  }
  unconfirmed.delete(key)
  return receipt
}
