import { z } from 'zod'
import { parseAgentJournalItemKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import {
  isRuntimePathAbsolute,
  normalizeRuntimePathSeparators
} from '../../../../../shared/file-access/cross-platform-path'
import type { Delivery } from '../../../../../shared/yang-deliveries'

const uuid = z.uuid()

// A pasted link or a user-chosen exec-*.png alone is not a generated image receipt.
function isGeneratedArtwork({ filename, operation, original }: Delivery) {
  if (
    !filename.startsWith('exec-') ||
    !filename.endsWith('.png') ||
    !uuid.safeParse(filename.slice(5, -4)).success ||
    !original ||
    !isRuntimePathAbsolute(original)
  ) {
    return false
  }
  const parts = normalizeRuntimePathSeparators(original).split('/')
  const thread = parts.at(-2)
  const split = operation.indexOf('#')
  if (
    parts.at(-3) !== 'generated_images' ||
    !uuid.safeParse(thread).success ||
    parts.at(-1) !== filename ||
    split < 1
  ) {
    return false
  }
  const item = parseAgentJournalItemKey(operation.slice(split + 1))
  return (
    item?.provider === 'orca' &&
    item.clientMessageId === `codex-item:${thread}:${filename.slice(0, -4)}`
  )
}

const labels = new WeakMap<readonly Delivery[], Map<string, string>>()

// Like DeliveryVersion, use the full inbox snapshot (recorded DESC, rowid DESC).
// Count pictures per topic. Different filenames do not establish a revision chain.
export function artworkLabel(row: Delivery, rows: readonly Delivery[]) {
  let index = labels.get(rows)
  if (!index) {
    index = new Map<string, string>()
    const counts = new Map<string, number>()
    for (const entry of rows.toReversed()) {
      if (isGeneratedArtwork(entry)) {
        const number = (counts.get(entry.room) ?? 0) + 1
        counts.set(entry.room, number)
        index.set(entry.id, `图稿 ${number}`)
      }
    }
    labels.set(rows, index)
  }
  return index.get(row.id)
}
