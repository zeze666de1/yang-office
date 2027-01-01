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
export type DeliveryReceipt = Pick<DeliverySource, 'operation' | 'person' | 'author'> & {
  /** A later reply may link the cabinet copy instead of the original workspace file. */
  original?: string
}
export const DELIVERY_USE_MAX = 160
/** An owner's attribution on a later adopted edition. Never exported into a group draft. */
export type DeliveryReuse = {
  id: string
  sourceId: string
  sourceAdopted: number
  targetAdopted: number
  change: string
  recorded: number
  revoked: number | null
}
export type DeliveryImage = Pick<DeliverySource, 'person' | 'operation'> & {
  sourceSha256: string
  sha256: string
  path: string | null
}
export type Delivery = Omit<DeliverySource, 'image'> & {
  id: string
  filename: string
  bytes: number
  /** Absent on editions saved before the cabinet began sealing its copies. */
  sha256?: string | null
  integrity?: 'verified' | 'changed' | 'legacy'
  /** Transient comparison token for a local review. Never a historical checksum. */
  reviewDigest?: string
  recorded: number
  adopted: number | null
  /** Other replies that linked the same edition in this topic. */
  relays?: DeliveryReceipt[]
  useNote?: string | null
  reuse?: DeliveryReuse[]
  /** Only returned for an explicit, same-room request for a particular saved version. */
  fileReference?: string
  preview?: string
  previewText?: string
  /** Valid only for the current local import. Never persisted in the cabinet. */
  imageSources?: DeliveryImage[]
}
export const DELIVERY_PATH_BATCH = 32
export type DeliveryDirectories = { directories: string[] }
export type DeliveryRequest =
  | { action: 'directories'; paths: string[] }
  | { action: 'list' }
  | { action: 'save'; source: DeliverySource; userSelected?: true }
  | { action: 'reveal'; id: string }
  | { action: 'reviewLegacy'; id: string; room: string }
  | { action: 'retainLegacy'; id: string; room: string; digest: string }
  | { action: 'reference'; id: string; room: string }
  | { action: 'preview'; id: string; textInRoom?: string }
  | { action: 'useNote'; id: string; adopted: number; previous: string | null; value: string }
  | { action: 'adopt'; id: string; value: boolean }
  | {
      action: 'reuse'
      id: string
      sourceId: string
      sourceAdopted: number
      targetAdopted: number
      previous: string | null
      change: string | null
    }
export type DeliveryBridge = {
  (request: Exclude<DeliveryRequest, { action: 'directories' }>): Promise<Delivery[]>
  (request: DeliveryRequest): Promise<Delivery[] | DeliveryDirectories>
}
