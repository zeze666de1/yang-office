import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { z } from 'zod'
import {
  submissions,
  subscribeToNativeChatComposerDraftAppend
} from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { botGroupRoom } from '../../../../../shared/bots/bot-group'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { companyKey } from '../company/profile-key'
import type { Seat } from './lesson'

const origin = lazyZodSchema(() =>
  z.object({
    rowId: z.string(),
    version: z.string(),
    groupId: z.string(),
    workspaceId: z.string(),
    personId: z.string(),
    sessionId: z.string(),
    savedAt: z.number(),
    single: z.literal(true).optional(),
    digest: z.string()
  })
)
export type LessonOrigin = z.infer<typeof origin>
type Draft = ReturnType<typeof readNativeChatComposerDraft>
const key = (scope: string) => companyKey(`yang.office.lesson.${scope}`)
const digest = (text: string) => bytesToHex(sha256(new TextEncoder().encode(text)))

// Later mentions may be added to the same edition. They do not change its original author or turn.
export function lessonVersion(row: Delivery) {
  return digest(
    JSON.stringify([row.id, row.room, row.operation, row.person, row.sha256, row.adopted])
  )
}

function revision(draft: Draft, workspaceId: string) {
  return draft.owner?.executionHostId === 'local' &&
    draft.owner.workspaceId === workspaceId &&
    !draft.images.length &&
    !draft.targetSelection &&
    !Object.keys(draft.pastedTextFiles ?? {}).length &&
    'savedAt' in draft &&
    typeof draft.savedAt === 'number'
    ? draft.savedAt
    : null
}

// One pointer per native draft, never its text or a copy of the attachment.
export function rememberLesson(row: Delivery, seat: Seat, text: string, single = false) {
  const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + seat.roomId
  const draft = readNativeChatComposerDraft(scope)
  const workspaceId = folderWorkspaceKey(seat.group.folderWorkspaceId)
  const savedAt = revision(draft, workspaceId)
  const member = botGroupRoom(seat.group, seat.threadId).members.find(
    (m) => m.botId === seat.personId
  )
  if (!member || !row.sha256 || !savedAt || draft.text.trim() !== text.trim()) {
    throw new Error('未能确认原草稿，请留在原话题核对。')
  }
  const value: LessonOrigin = {
    rowId: row.id,
    version: lessonVersion(row),
    groupId: seat.group.id,
    workspaceId,
    personId: member.botId,
    sessionId: member.sessionId,
    savedAt,
    ...(single ? { single: true } : {}),
    digest: digest(draft.text)
  }
  try {
    localStorage.setItem(key(scope), JSON.stringify(value))
  } catch {
    throw new Error('草稿还在原话题，但未保存带教凭据。请先核对原话题，暂勿发送。')
  }
}

export function lessonOrigin(roomId: string, text: string, sending = false) {
  if (!text) {
    return
  }
  const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + roomId
  try {
    const name = key(scope)
    const raw = localStorage.getItem(name)
    if (!raw) {
      return
    }
    const proof = origin.parse(JSON.parse(raw))
    const current = readNativeChatComposerDraft(scope)
    if (
      revision(current, proof.workspaceId) !== proof.savedAt ||
      current.text !== text ||
      digest(text) !== proof.digest
    ) {
      return
    }
    if (sending) {
      const pending = submissions.get(scope)
      const submission = pending?.size === 1 ? [...pending][0] : undefined
      const submitted = submission?.draft
      if (pending && (!submitted || revision(submitted, proof.workspaceId) !== proof.savedAt)) {
        return
      }
      if (submission && submitted) {
        // A failed admission appends the very same captured object after releasing it.
        // Never carry the origin over to unrelated edits or a paste with identical words.
        const stop = submission.stopObserving
        submission.stopObserving = () => {
          stop()
          const off = subscribeToNativeChatComposerDraftAppend(scope, (addition, previous) => {
            if (addition !== submitted || previous.text || previous.images.length) {
              return
            }
            const restored = readNativeChatComposerDraft(scope)
            const savedAt = revision(restored, proof.workspaceId)
            if (savedAt && restored.text === submitted.text) {
              try {
                if (key(scope) === name && localStorage.getItem(name) === raw) {
                  localStorage.setItem(name, JSON.stringify({ ...proof, savedAt }))
                }
              } catch {
                // Storage loss must never interrupt a native hand-back.
              }
            }
          })
          queueMicrotask(off)
        }
      }
    }
    return proof
  } catch {
    // A missing or unreadable receipt never claims an ordinary draft.
    return undefined
  }
}
