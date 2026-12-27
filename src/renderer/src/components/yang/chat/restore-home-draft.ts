import {
  load,
  submissions
} from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { appendNativeChatDraftCache } from '@/components/native-chat/drafts/native-chat-draft-views'
import { readHostBots } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'

// The catalog can remount the pane before openBotChat returns. The draft cache reaches
// both a mounted editor and one that has yet to open, without removing the original.
export function restoreHomeDraft(
  bot: Bot,
  previous: string,
  next: string,
  profile: string | null | undefined
) {
  const state = useAppStore.getState()
  if (
    !profile ||
    state.activeOrcaProfileId !== profile ||
    !state.workspaceSessionReady ||
    !load.hydrated ||
    load.gaveUp ||
    previous === next ||
    previous !== bot.chatSessionId
  ) {
    return
  }
  const current = readHostBots(bot.hostId).find((b) => b.id === bot.id)
  if (
    current?.chatSessionId !== next ||
    current.hostId !== bot.hostId ||
    current.folderWorkspaceId !== bot.folderWorkspaceId
  ) {
    return
  }
  const from = structuredAgentSessionDraftScopeKey(previous)
  const to = structuredAgentSessionDraftScopeKey(next)
  const source = readNativeChatComposerDraft(from)
  const target = readNativeChatComposerDraft(to)
  if (
    source.owner?.executionHostId !== bot.hostId ||
    source.owner.workspaceId !== folderWorkspaceKey(bot.folderWorkspaceId) ||
    !source.text.trim() ||
    source.images.length ||
    source.pastedTextFiles ||
    source.document?.content?.some(
      (block) =>
        block.type !== 'paragraph' ||
        block.content?.some((node) => node.type !== 'text' && node.type !== 'hardBreak')
    ) ||
    submissions.has(from) ||
    submissions.has(to) ||
    target.text ||
    target.document ||
    target.images.length ||
    target.targetSelection
  ) {
    return
  }
  appendNativeChatDraftCache(to, source.text, source.owner)
}
