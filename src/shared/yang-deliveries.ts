import { z } from 'zod'
import { filePreviewExtension } from './file-preview/file-preview-kind'
import { lazyZodSchema } from './schema/lazy-zod-schema'

export const DeliverySource = lazyZodSchema(() =>
  z.object({
    room: z.string().min(1),
    operation: z.string().min(1),
    person: z.string().min(1),
    author: z.string(),
    original: z.string().min(1),
    image: z.boolean().optional()
  })
)

const readableText = new Set([
  '.txt',
  '.text',
  '.log',
  '.csv',
  '.tsv',
  '.srt',
  '.vtt',
  '.json',
  '.yaml',
  '.yml',
  '.ini',
  '.xml'
])

export function deliveryTextKind(filename: string) {
  const extension = filePreviewExtension(filename)
  if (['.md', '.mdx', '.markdown'].includes(extension)) {
    return 'markdown'
  }
  return readableText.has(extension) ? 'text' : null
}

export type DeliverySource = z.infer<typeof DeliverySource>
export type DeliveryReceipt = Pick<DeliverySource, 'operation' | 'person' | 'author'>
export const DELIVERY_USE_MAX = 160
export type Delivery = Omit<DeliverySource, 'image'> & {
  id: string
  filename: string
  bytes: number
  recorded: number
  adopted: number | null
  /** Other replies that linked the same edition in this topic. */
  relays?: DeliveryReceipt[]
  useNote?: string | null
  /** Only returned for an explicit, same-room request for a particular saved version. */
  fileReference?: string
  preview?: string
  previewText?: string
}
export type DeliveryRequest =
  | { action: 'list' }
  | { action: 'save'; source: DeliverySource; userSelected?: true }
  | { action: 'reveal'; id: string }
  | { action: 'reference'; id: string; room: string }
  | { action: 'preview'; id: string; textInRoom?: string }
  | { action: 'useNote'; id: string; adopted: number; previous: string | null; value: string }
  | { action: 'adopt'; id: string; value: boolean }
export type DeliveryBridge = (request: DeliveryRequest) => Promise<Delivery[]>
