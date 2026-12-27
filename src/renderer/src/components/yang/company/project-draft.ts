import { load } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { readNativeChatReplyTarget } from '@/components/native-chat/composer/reply/native-chat-reply-target'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { sameNativeChatComposerDraftImages } from '@/components/native-chat/drafts/native-chat-composer-draft-comparison'
import type { NativeChatComposerDraftImage } from '@/components/native-chat/drafts/native-chat-composer-draft-storage'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import { hasNativeChatStagedFiles } from '@/components/native-chat/drafts/native-chat-draft-attachment-staging'
import { hasRestoredNativeChatDraftPaths } from '@/components/native-chat/drafts/native-chat-staged-upload-queue'
import { appendNativeChatDraftCache } from '@/components/native-chat/drafts/native-chat-draft-views'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { prepareOrder, type Order } from './native-group'
import { currentDirectory } from './directory-store'

export async function prepareGroupDraft(order: Order, signal: AbortSignal): Promise<void> {
  return prepareEmptyGroupDraft(order, signal, () => prepareOrder(order, signal))
}

export async function prepareEmptyGroupDraft(
  { directory, threadId }: Pick<Order, 'directory' | 'threadId'>,
  signal: AbortSignal,
  prepare: () => Promise<{
    group: Order['room']
    text: string
    images?: readonly NativeChatComposerDraftImage[]
  }>
): Promise<void> {
  await hydrateNativeChatComposerDrafts()
  signal.throwIfAborted()
  if (!load.hydrated || load.gaveUp) {
    throw new Error('原群草稿尚未完整恢复，请先在群内核对。')
  }
  const { group: room, text, images } = await prepare()
  signal.throwIfAborted()
  if (currentDirectory() !== directory) {
    throw new Error('组织资料已变化，请重新核对。')
  }
  const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + (threadId ?? room.id)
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
    throw new Error('原群已有草稿、附件或引用，已保留，请先在原群处理。')
  }
  const saved = appendNativeChatDraftCache(
    scope,
    text,
    {
      workspaceId: folderWorkspaceKey(room.folderWorkspaceId),
      executionHostId: room.hostId
    },
    images
  )
  const written = readNativeChatComposerDraft(scope)
  if (
    !saved ||
    written.text.trim() !== text.trim() ||
    !sameNativeChatComposerDraftImages(written.images, images ?? [])
  ) {
    throw new Error('未能核实草稿，请到原群查看。没有发送。')
  }
}
