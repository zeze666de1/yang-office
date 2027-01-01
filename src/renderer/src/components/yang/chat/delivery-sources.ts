import { createNativeChatFileHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'
import type { NativeChatFileOpener } from '@/components/native-chat/links/actions/use-native-chat-file-link-click'
import { resolveNativeChatFileLink } from '@/components/native-chat/links/actions/native-chat-file-link'
import type { NativeChatFileLinkContext } from '@/components/native-chat/links/actions/native-chat-file-link-context'
import { isGeneratedImageOperation } from '../../../../../shared/native-chat/transcript/images/native-chat-generated-image'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { botGroupCompletedReply, type BotGroupTurn } from '../../../../../shared/bots/bot-group'
import {
  DELIVERY_PATH_BATCH,
  type Delivery,
  type DeliveryReceipt,
  type DeliverySource
} from '../../../../../shared/yang-deliveries'
import {
  isRuntimePathAbsolute,
  normalizeRuntimePathForComparison
} from '../../../../../shared/file-access/cross-platform-path'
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

// Only explicit Markdown links need a folder check. Generated images use a separate
// authorization path, and must never put their inline bytes in a metadata request.
export async function deliveryDirectories(paths: string[], signal: AbortSignal) {
  const directories = new Set<string>()
  const read = window.api?.yangDeliveries
  if (!read) {
    return directories
  }
  for (let i = 0; i < paths.length; i += DELIVERY_PATH_BATCH) {
    if (signal.aborted) {
      break
    }
    const batch = paths.slice(i, i + DELIVERY_PATH_BATCH)
    const result = await read({ action: 'directories', paths: batch }).catch(() => null)
    if (result && !Array.isArray(result)) {
      for (const path of result.directories) {
        directories.add(path)
      }
    }
  }
  return directories
}

function fromReply(receipt: DeliveryReceipt, person: string, operation: string, image: boolean) {
  // A collapsed transcript can retain only the turn link, not its native image item.
  return (
    receipt.person === person &&
    (receipt.operation === operation || (!image && receipt.operation.startsWith(`${operation}#`)))
  )
}

export function deliveredBy(row: Delivery, person: string, operation: string, image = false) {
  return [row, ...(row.relays ?? [])].some((r) => fromReply(r, person, operation, image))
}

// A relay with its own path may refer to a cabinet copy, not the author's working file.
export function receiptWorkingFile(
  row: Delivery,
  room: string,
  turn: BotGroupTurn,
  opener: Pick<NativeChatFileOpener, 'resolvePath'> | undefined
) {
  if (!opener || turn.revoked || row.room !== room || !isRuntimePathAbsolute(row.original)) {
    return
  }
  const key = sourceKey(row.original)
  const matches = [row, ...(row.relays ?? [])].some(
    (ref) =>
      ref.person === turn.botId &&
      ref.operation === turn.operationId &&
      (ref.original === undefined || sourceKey(ref.original) === key)
  )
  if (
    !matches ||
    deliveryLinks(turn).some((link) => sourceKey(opener.resolvePath(link.href) ?? '') === key)
  ) {
    return
  }
  const href = createNativeChatFileHref(row.original, 'literal')
  const path = opener.resolvePath(href)
  return path && sourceKey(path) === key ? { href, path } : undefined
}

export function frozenDelivery(rows: readonly Delivery[], source: DeliverySource) {
  const key = sourceKey(source.original)
  const { person, operation, image = false } = source
  return rows.find((row) => {
    if (row.room !== source.room) {
      return false
    }
    const original =
      sourceKey(row.original) === key || (!row.original && key.startsWith('data:image/'))
    if (original && fromReply(row, person, operation, image)) {
      return true
    }
    return row.relays?.some((relay) => {
      // A cabinet mention has its own path. Never combine one relay's author or
      // operation with another relay's path, or with the original workspace path.
      if (relay.original === undefined) {
        return original && fromReply(relay, person, operation, image)
      }
      return (
        row.person === person &&
        relay.person === person &&
        relay.operation === operation &&
        !!row.sha256 &&
        row.integrity === 'verified' &&
        sourceKey(relay.original) === key &&
        key.split('/').at(-2) === row.id
      )
    })
  })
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
