import { resolveNativeChatFileLink } from '@/components/native-chat/links/actions/native-chat-file-link'
import type { NativeChatFileLinkContext } from '@/components/native-chat/links/actions/native-chat-file-link-context'
import { isGeneratedImageOperation } from '../../../../../shared/native-chat/transcript/images/native-chat-generated-image'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { botGroupCompletedReply, type BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery, DeliverySource } from '../../../../../shared/yang-deliveries'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import { deliveryLinks } from './room-receipts'

// A generated image and its Markdown link can spell the same Windows path differently.
// Keep the native spelling for file access. Never normalize embedded image bytes.
function sourceKey(original: string) {
  return original.startsWith('data:') ? original : normalizeRuntimePathForComparison(original)
}

export function deliverySources(
  room: string,
  turn: BotGroupTurn,
  items: readonly AgentJournalRenderItem[],
  context?: NativeChatFileLinkContext
) {
  const files = new Map<string, DeliverySource>()
  const add = (original: string, image: boolean, operation: string) => {
    const key = sourceKey(original)
    if (original && (!files.has(key) || image)) {
      files.set(key, {
        room,
        operation,
        author: turn.botName,
        person: turn.botId,
        original,
        image
      })
    }
  }
  if (!turn.revoked) {
    if (context) {
      const reply = botGroupCompletedReply(items)?.full
      for (const { href } of deliveryLinks(reply ? { ...turn, reply } : turn)) {
        const file = resolveNativeChatFileLink(href, context)
        if (file && !file.isDirectoryHint) {
          add(file.absolutePath, false, turn.operationId)
        }
      }
    }
    for (const { body, itemId } of items) {
      if (
        body.kind !== 'message' ||
        body.role !== 'assistant' ||
        !body.blocks.some(isGeneratedImageOperation)
      ) {
        continue
      }
      for (const block of body.blocks) {
        if (block.type !== 'image-ref') {
          continue
        }
        const path = block.path ?? block.url
        if (path && (block.path || path.startsWith('data:image/'))) {
          add(path, true, `${turn.operationId}#${itemId}`)
        }
      }
    }
  }
  return [...files.values()]
}

export function deliveredBy(row: Delivery, person: string, operation: string, image = false) {
  // A collapsed transcript can retain only the turn link, not its native image item.
  return [row, ...(row.relays ?? [])].some(
    (receipt) =>
      receipt.person === person &&
      (receipt.operation === operation || (!image && receipt.operation.startsWith(`${operation}#`)))
  )
}

export function frozenDelivery(rows: readonly Delivery[], source: DeliverySource) {
  const key = sourceKey(source.original)
  return rows.find(
    (row) =>
      row.room === source.room &&
      deliveredBy(row, source.person, source.operation, source.image) &&
      (sourceKey(row.original) === key ||
        (!row.original && source.original.startsWith('data:image/')))
  )
}

/** The explicit receipt action names one current file, even if several replies linked it. */
export function copyGroupKey(source: DeliverySource) {
  return JSON.stringify([
    source.room,
    source.original.startsWith('data:') ? source.operation : source.original
  ])
}

export function pendingCopies(sources: readonly DeliverySource[], saved: readonly Delivery[]) {
  const byPath = new Map<string, DeliverySource[]>()
  for (const source of sources) {
    if (frozenDelivery(saved, source)) {
      continue
    }
    const key = copyGroupKey(source)
    const entries = byPath.get(key) ?? []
    entries.push(source)
    byPath.set(key, entries)
  }
  return [...byPath.values()].toReversed()
}
