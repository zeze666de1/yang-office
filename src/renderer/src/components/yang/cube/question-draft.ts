import { addressedGroupDraft } from '@/components/bots/bot-group-room-tools'
import {
  createNativeChatReplyTarget,
  readNativeChatReplyTarget,
  setNativeChatReplyTarget
} from '@/components/native-chat/composer/reply/native-chat-reply-target'
import { withNativeChatReplyContext } from '@/components/native-chat/composer/reply/native-chat-reply-quote'
import { load } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { hasNativeChatStagedFiles } from '@/components/native-chat/drafts/native-chat-draft-attachment-staging'
import { hasRestoredNativeChatDraftPaths } from '@/components/native-chat/drafts/native-chat-staged-upload-queue'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { appendNativeChatDraftCache } from '@/components/native-chat/drafts/native-chat-draft-views'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { readHostBots } from '@/lib/bot-catalog'
import { botGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import { botGroupSingleRecipient } from '../../../../../shared/bots/bot-group-mentions'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import {
  nativeChatAttachmentSpans,
  isAbsoluteChatPath
} from '../../../../../shared/native-chat/attachments/native-chat-text-attachment-references'
import { splitImageReferences } from '../../../../../shared/native-chat/attachments/native-chat-image-reference'
import { isCurrentRoomQuestion } from '../chat/room-signals'
import { officeRouting } from '../chat/room-routing'
import { currentDirectory } from '../company/directory-store'
import { checkRoom } from '../company/native-group'
import type { FollowUp } from './questions'

// This is a quoted reply in an existing conversation, not a new project order.
// Recheck both the live seat and the exact, still-open post before touching the composer.
export async function draftQuestionReply(
  q: FollowUp,
  before: BotGroup,
  option: string | undefined,
  signal: AbortSignal
) {
  const directory = currentDirectory()
  const project = projectOf(directory, before)
  if (
    before.id !== q.group ||
    project.archivedAt ||
    isReleased(project, before, q.botId) ||
    before.remoteMembers?.length ||
    (option !== undefined && !q.options.includes(option))
  ) {
    throw new Error('请回原群核对这条提问和当前席位。')
  }
  if (
    option &&
    (nativeChatAttachmentSpans(option, isAbsoluteChatPath).length ||
      splitImageReferences(option).some((part) => typeof part !== 'string'))
  ) {
    throw new Error('选项带有文件引用，请回原帖查看，不会自动带入附件。')
  }
  await hydrateNativeChatComposerDrafts()
  signal.throwIfAborted()
  if (!load.hydrated || load.gaveUp) {
    throw new Error('原群草稿还没恢复，请先回群查看。')
  }
  const { group } = await checkRoom(before, directory, signal)
  const page = await callBotGroupRpc<BotGroupTranscript>(group, 'bots.groups.read', {
    groupId: q.group,
    threadId: q.thread
  })
  signal.throwIfAborted()
  const room = botGroupRoom(group, q.thread)
  const people = readHostBots(group.hostId)
  const seat = room.members.find((m) => m.botId === q.botId && m.sessionId === q.sessionId)
  const person = people.find((b) => b.id === q.botId)
  if (
    currentDirectory() !== directory ||
    !person ||
    person.paused ||
    !seat ||
    page.group.id !== q.group ||
    page.group.hostId !== group.hostId ||
    page.group.revision !== group.revision ||
    !page.group.members.some((m) => m.botId === q.botId && m.sessionId === q.sessionId)
  ) {
    throw new Error('提问或成员刚有变化，请回原话题核对。')
  }
  if (!isCurrentRoomQuestion(q, group, page.messages)) {
    throw new Error('未核实仍在等答的原帖，请先回原话题查看。')
  }
  const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + q.room
  const draft = readNativeChatComposerDraft(scope)
  if (
    draft.text ||
    draft.images.length ||
    draft.targetSelection ||
    Object.keys(draft.pastedTextFiles ?? {}).length ||
    readNativeChatReplyTarget(scope) ||
    hasNativeChatStagedFiles(scope) ||
    hasRestoredNativeChatDraftPaths(scope)
  ) {
    throw new Error('原话题已有草稿、附件或引用，已保留。请先回原帖处理。')
  }
  const owner = {
    workspaceId: folderWorkspaceKey(group.folderWorkspaceId),
    executionHostId: group.hostId
  }
  // The transcript, not the operation id, decides which row the quote links to.
  const target = {
    ...createNativeChatReplyTarget({
      messageId: '',
      author: 'agent',
      botId: q.botId,
      botName: q.name,
      text: q.block
    }),
    owner
  }
  const routing = officeRouting(directory, group, q.room, people)
  const words = addressedGroupDraft(room, people, option ?? '', q.botId, routing)
  if (
    words === null ||
    botGroupSingleRecipient(words, room, people) !== q.botId ||
    botGroupSingleRecipient(withNativeChatReplyContext(words, target, q.name), room, people) !==
      q.botId
  ) {
    throw new Error('这条选项可能点到另一位同事。请回原帖手动回复。')
  }
  if (
    option &&
    (!appendNativeChatDraftCache(scope, words, owner) ||
      readNativeChatComposerDraft(scope).text !== words)
  ) {
    throw new Error('未能核对回话草稿。请回原帖查看，没有发送。')
  }
  setNativeChatReplyTarget(scope, target)
  return target.id
}
