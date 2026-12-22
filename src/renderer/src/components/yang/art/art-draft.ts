import { nativeChatComposerScopeDestination } from '@/components/native-chat/composer/focus/native-chat-composer-destination'
import { insertNativeChatComposerDraftText } from '@/components/native-chat/drafts/native-chat-composer-draft-insertion'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { getIntlLocale } from '@/i18n/i18n'
import type { NativeChatComposerImageAttachment } from '@/components/native-chat/attachments/chips/native-chat-image-attachment'
import {
  isAgentConvertibleImagePath,
  isAgentInlineImagePath
} from '../../../../../shared/native-chat/input/composer/agent-inline-image-types'

export type ArtAction = 'draw' | 'edit'

export function isArtReference({
  unavailableName,
  pendingName
}: NativeChatComposerImageAttachment): boolean {
  return (
    unavailableName === undefined &&
    (pendingName === undefined ||
      isAgentInlineImagePath(pendingName) ||
      isAgentConvertibleImagePath(pendingName))
  )
}

/** Append in the addressed chat, including while it is opening. Never replace the selection or send. */
export function prefillArtDraft(
  scopeKey: string,
  action: ArtAction,
  { agent, locale = getIntlLocale() }: { agent?: string; locale?: string } = {}
): void {
  const prompts = locale.startsWith('zh')
    ? {
        draw: '请用绘图工具画一张图，把原图文件发回来。',
        edit: '请用绘图工具修改附图，其余部分保持不变。保留原图，发回新图文件。'
      }
    : {
        draw: 'Use the image tool to create an image and return the original file.',
        edit: 'Edit the attached image with the image tool. Keep everything else unchanged and return a new file.'
      }
  const text = `${agent === 'codex' ? '$imagegen ' : ''}${prompts[action]}\n`
  if (readNativeChatComposerDraft(scopeKey).text.includes(text.trimEnd())) {
    return
  }
  const composer = nativeChatComposerScopeDestination(scopeKey)
  if (composer?.acceptsText() && !composer.isComposing?.()) {
    composer.appendText(text)
  } else {
    insertNativeChatComposerDraftText(scopeKey, text, { draftOnly: true })
  }
}
