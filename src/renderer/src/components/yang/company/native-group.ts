import { groupPost } from '@/components/bots/bot-group-room-tools'
import { readHostBots } from '@/lib/bot-catalog'
import { readBotHostState } from '@/lib/bot-catalog-snapshot'
import { readBotGroupsForOpen, refreshBotHostGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { callBotRpc } from '@/lib/bot-hosts'
import { recordedPost } from '../chat/room-receipts'
import { withRoomSources } from '../chat/room-sources'
import {
  BotGroupSend,
  botGroupRoom,
  type BotGroup,
  type BotGroupMessage
} from '../../../../../shared/bots/bot-group'
import {
  botGroupSingleRecipient,
  roomMentions
} from '../../../../../shared/bots/bot-group-mentions'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  isChatAttachmentStorePath,
  nativeChatAttachmentPaths
} from '../../../../../shared/native-chat/attachments/native-chat-text-attachment-references'
import { isAgentInlineImagePath } from '../../../../../shared/native-chat/input/composer/agent-inline-image-types'
import { formatNativeChatFileReference } from '../../../../../shared/native-chat/input/composer/agent-image-paste'
import {
  assignRequest,
  leadForGroup,
  type RequestKind
} from '../../../../../shared/yang-company/dispatch'
import {
  isReleased,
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
  return { group: saved, threadId }
}

export type Order = {
  room: BotGroup
  directory: Directory
  project: Project
  peer: string | null
  threadId?: string
  kind: RequestKind
  expectedLeadId?: string
  images?: string[]
  attachments?: readonly { path: string }[]
  messageId?: string
  workRevision?: number
  /** A stopped work order resumes with its original installer, without a new delegation. */
  continuation?: true
  check?: () => void
}

export async function prepareOrder(order: Order, signal: AbortSignal) {
  const { room, directory, project, peer, kind, threadId } = order
  const { group, members } = await checkRoom(room, directory, signal)
  const thread = threadId && group.threads?.find((t) => t.id === threadId)
  if (threadId && !thread) {
    throw new Error('未找到原话题，未转发到主群。')
  }
  const current = projectOf(directory, group)
  if (current.archivedAt) {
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
  if (order.continuation) {
    const original = botGroupRoom(room, threadId).members.find((m) => m.botId === leadId)
    const target = botGroupRoom(group, threadId)
    const mentions = roomMentions(work.brief, target, members).filter((m) => m.match !== 'none')
    if (
      kind !== 'work' ||
      peer !== null ||
      order.expectedLeadId !== leadId ||
      isReleased(current, group, leadId) ||
      !order.messageId?.trim() ||
      !Number.isSafeInteger(order.workRevision) ||
      (order.workRevision ?? 0) < 1 ||
      !original?.stoppedThroughSequence ||
      seat.stoppedThroughSequence !== original.stoppedThroughSequence ||
      seat.sessionId !== original.sessionId ||
      mentions.length !== 1 ||
      mentions[0].start !== 0 ||
      mentions[0].match !== 'member' ||
      botGroupSingleRecipient(work.brief, target, members) !== leadId
    ) {
      throw new Error('续办需核对原单版次、被停的原会话和本人点名，请回原话题查看。')
    }
    // Keep assignRequest's membership checks, but not its general delegation instructions.
    return { group, seat, text: work.brief, members }
  }
  return { group, seat, text, members }
}

// Reuse Orca's idempotency key for a manual retry while acknowledgement is uncertain.
const unconfirmed = new Map<string, string>()

export async function postOrder(order: Order, signal: AbortSignal) {
  const images = [...(order.images ?? [])]
  const files = order.attachments?.map((item) => item.path) ?? []
  if (
    images.some((path) => !isChatAttachmentStorePath(path) || !isAgentInlineImagePath(path)) ||
    files.some((path) => !isChatAttachmentStorePath(path) || isAgentInlineImagePath(path))
  ) {
    throw new Error('参考件尚未存入对应的聊天附件库，请重新选择原件。')
  }
  const prepared = await prepareOrder(order, signal)
  const { group, seat, text, members } = prepared
  const { threadId, workRevision } = order
  const groupId = group.id
  const key = JSON.stringify([
    groupId,
    threadId,
    seat.botId,
    seat.sessionId,
    text,
    workRevision,
    images,
    files
  ])
  const body = await withRoomSources({
    group,
    team: members,
    personId: seat.botId,
    addressed: text,
    directory: order.directory,
    projectId: order.project.projectId ?? null,
    projectRoom: true,
    taskId: threadId,
    intent: order.project.brief,
    signal
  })
  // GroupSend accepts image paths. Other files use the composer's native @ references.
  const content = [body, ...files.map(formatNativeChatFileReference)].join('\n')
  if (files.length || order.continuation) {
    // Source lookup can outlive the stopped seat or the name the owner saw.
    const latest = order.continuation ? await prepareOrder(order, signal) : prepared
    const attached = new Set(nativeChatAttachmentPaths(content))
    const recipient = botGroupSingleRecipient(
      content,
      botGroupRoom(latest.group, threadId),
      latest.members
    )
    if (
      recipient !== seat.botId ||
      latest.text !== text ||
      latest.seat.sessionId !== seat.sessionId ||
      files.some((path) => !attached.has(path))
    ) {
      throw new Error('没能核对原附件或收件人，交办单已保留。')
    }
  }
  const messageId = unconfirmed.get(key) ?? order.messageId ?? createNonSecureContextUuid()
  if (order.continuation && messageId !== order.messageId) {
    throw new Error('已有同一份续办等待回执，请先查看原话题。')
  }
  const post = BotGroupSend.parse(groupPost(group, threadId, messageId, content, images, 'queue'))
  signal.throwIfAborted()
  if (currentDirectory() !== order.directory) {
    throw new Error('资料已更新，请核对后再发。')
  }
  order.check?.()
  signal.throwIfAborted()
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
  if (
    receipt.text !== post.text ||
    (receipt.images?.length ?? 0) !== images.length ||
    images.some((path, index) => receipt.images?.[index]?.path !== path)
  ) {
    throw new Error('原群记录与本次正文或附图不符，请先核对原单，未自动重发。')
  }
  const turn = receipt.turns.find((t) => t.botId === seat.botId && t.sessionId === seat.sessionId)
  if (
    !turn ||
    turn.error ||
    turn.revoked ||
    (turn.outcome && turn.outcome !== 'success') ||
    (order.continuation && (receipt.turns.length !== 1 || receipt.rootRequestId))
  ) {
    throw new Error('原话题已有记录，未确认接手，请回群查看，勿重复交办。')
  }
  unconfirmed.delete(key)
  return receipt
}
