import { convertImageBlobToPng } from '@/lib/clipboard/images/image-blob-png'
import { isChatAttachmentStorePath } from '../../../../../shared/native-chat/attachments/native-chat-text-attachment-references'
import { AGENT_SESSION_MESSAGE_IMAGE_MAX_COUNT } from '../../../../../shared/agent-session/agent-session-attachments'
import { imageFile } from '../building/use-picture'
import type { WorkAttachment } from '../works'

export const maxPictures = AGENT_SESSION_MESSAGE_IMAGE_MAX_COUNT
const imageVersion = 'chat-image'

// Follow the native composer’s generated-image path. Never infer an attachment from a clipboard
// read or keep the source path in the work brief.
export async function keepSelectedImage(file: File): Promise<WorkAttachment> {
  if (!imageFile.test(file.name)) {
    throw new Error('请选择 PNG、JPEG、WebP 或 GIF 图片。')
  }
  const png = await convertImageBlobToPng(file, { downscaleToFit: true })
  const label = file.name.replace(/\.[^.]+$/, '.png')
  return keepPng(label, new Uint8Array(await png.arrayBuffer()))
}

export async function keepPng(label: string, png: Uint8Array): Promise<WorkAttachment> {
  const id = await window.api.ui.saveClipboardImageAsTempFile({
    png,
    fileName: label,
    forNativeChatDraft: true,
    forStructuredChat: true
  })
  if (!id || !isChatAttachmentStorePath(id)) {
    throw new Error('图片未存到当前公司的聊天附件库，请重新选择。')
  }
  return { id, label, version: imageVersion }
}

export function referenceImages(items: readonly WorkAttachment[]): string[] {
  return items
    .filter((item) => item.version === imageVersion)
    .map((image) => {
      if (!isChatAttachmentStorePath(image.id)) {
        throw new Error('原参考图已失效，请重新选择。')
      }
      return image.id
    })
}

export function retainedReferences(items: readonly WorkAttachment[]) {
  return items.filter((item) => item.version !== imageVersion)
}
