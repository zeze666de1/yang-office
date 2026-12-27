import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { load } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  clearNativeChatComposerDraftIfUnchanged,
  readNativeChatComposerDraft
} from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { readNativeChatReplyTarget } from '@/components/native-chat/composer/reply/native-chat-reply-target'
import { hasNativeChatStagedFiles } from '@/components/native-chat/drafts/native-chat-draft-attachment-staging'
import { hasRestoredNativeChatDraftPaths } from '@/components/native-chat/drafts/native-chat-staged-upload-queue'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { currentDirectory } from '../company/directory-store'
import type { Directory } from '../../../../../shared/yang-company/directory'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { lessonOrigin } from './lesson-origin'
import { useAction } from './lesson-actions'

type Props = {
  row: Delivery
  company: { directory: Directory; groups: readonly BotGroup[]; bots: readonly { id: string }[] }
  onProject: (room: string) => void
}
type Pending = {
  id: string
  title: string
  savedAt: number
  draft: ReturnType<typeof readNativeChatComposerDraft>
  directory: Directory
}

export function PendingLessons({ row, company, onProject }: Props) {
  const [items, setItems] = useState<Pending[]>()
  const { run, busy, problem } = useAction()
  async function inspect(signal: AbortSignal) {
    setItems(undefined)
    await hydrateNativeChatComposerDrafts()
    signal.throwIfAborted()
    const { directory, groups } = company
    if (!load.hydrated || load.gaveUp || currentDirectory() !== directory) {
      throw new Error('草稿或名册尚未读全，请稍后再查。')
    }
    const found: Pending[] = []
    for (const group of groups) {
      if (group.hostId !== 'local') {
        continue
      }
      for (const room of [group, ...(group.threads ?? [])]) {
        const draft = readNativeChatComposerDraft(BOT_GROUP_DRAFT_SCOPE_PREFIX + room.id)
        const proof = lessonOrigin(room.id, draft.text)
        if (proof?.rowId !== row.id || proof.groupId !== group.id) {
          continue
        }
        const title = 'name' in room ? group.name : `${group.name} · ${room.title || '话题'}`
        found.push({ id: room.id, title, draft, directory, savedAt: proof.savedAt })
      }
    }
    setItems(found)
  }
  function remove({ id, draft, directory, savedAt }: Pending) {
    const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + id
    const current = readNativeChatComposerDraft(scope)
    const proof = lessonOrigin(id, current.text)
    if (
      proof?.rowId !== row.id ||
      proof.savedAt !== savedAt ||
      currentDirectory() !== directory ||
      !load.hydrated ||
      load.gaveUp ||
      current.images.length ||
      current.targetSelection ||
      Object.keys(current.pastedTextFiles ?? {}).length ||
      current.owner?.workspaceId !== draft.owner?.workspaceId ||
      current.owner?.executionHostId !== draft.owner?.executionHostId ||
      readNativeChatReplyTarget(scope) ||
      hasNativeChatStagedFiles(scope) ||
      hasRestoredNativeChatDraftPaths(scope) ||
      !clearNativeChatComposerDraftIfUnchanged(scope, draft)
    ) {
      throw new Error('草稿已变化或另有附件、回复，请到原话题核对。已保留草稿。')
    }
    setItems((items) => items?.filter((i) => i.id !== id))
  }
  return (
    <div className="space-y-1">
      <Button size="xs" variant="outline" disabled={busy} onClick={() => void run(inspect)}>
        查待发带教草稿
      </Button>
      {items?.length === 0 && <p>未找到可核对的原草稿。改写或复制过的内容请到原话题查看。</p>}
      {items?.map((item) => (
        <details key={item.id}>
          <summary>待发 · {item.title}</summary>
          <p>只撤下这份未改动的带教草稿。已发消息和柜内原件保留。</p>
          <Button size="xs" variant="link" onClick={() => onProject(item.id)}>
            去原话题核对
          </Button>
          <Button size="xs" disabled={busy} onClick={() => void run(async () => remove(item))}>
            撤下这份草稿
          </Button>
        </details>
      ))}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
