import { useContext, useEffect, useMemo, useState } from 'react'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery, DeliveryImage } from '../../../../../shared/yang-deliveries'
import { routeNativeChatHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'
import { normalizeRuntimePathForComparison as key } from '../../../../../shared/file-access/cross-platform-path'
import { sha256 } from '../../../../../shared/hashing/sha256'
import { bytesToHex } from '../../../../../shared/hashing/orca-hook-content-hash'
import { filesystemPathToFileUri } from '../../../../../shared/file-links/file-uri-path'
import { deliveryLinks } from '../../../../../shared/yang-delivery-links'
import { resolveNativeChatFileLink } from '@/components/native-chat/links/actions/native-chat-file-link'
import type { NativeChatFileLinkContext } from '@/components/native-chat/links/actions/native-chat-file-link-context'
import { NativeChatMarkdownImage } from '@/components/native-chat/media/images/NativeChatMarkdownImage'
import { NativeChatMarkdownImageOwnerContext } from '@/components/native-chat/media/images/native-chat-markdown-image-owner'
import { useLocalImageSrcResult } from '@/components/editor/document-images/useLocalImageSrc'
import { chatImageAccess } from '@/lib/files/access/local-file-access'
import { basename } from '@/lib/path'
import { receiptWorkingFile } from './delivery-sources'
import { useDeskEditions } from './inbox-store'

const access = chatImageAccess()

// Verify the exact blob held by the normal, permission-checked image lease.
// While loading or after a mismatch keep the label, never try the historical root.
function ReceiptImage({ image, alt }: { image: DeliveryImage; alt: string }) {
  const owner = useContext(NativeChatMarkdownImageOwnerContext)
  const runtime = owner?.runtimeContext
  const path =
    owner?.isVisible && runtime?.target.kind === 'local' && !runtime.connectionId
      ? image.path
      : null
  const { src, status } = useLocalImageSrcResult(
    path ? filesystemPathToFileUri(path) : undefined,
    path ?? '',
    null,
    runtime,
    access
  )
  const [verified, setVerified] = useState<string>()
  const current = path && status === 'ready' && src?.startsWith('blob:') ? src : undefined
  useEffect(() => {
    if (!current) {
      return undefined
    }
    const controller = new AbortController()
    void fetch(current, { signal: controller.signal })
      .then((r) => r.arrayBuffer())
      .then((b) => crypto.subtle.digest('SHA-256', b))
      .then((hash) => {
        if (!controller.signal.aborted && bytesToHex(new Uint8Array(hash)) === image.sha256) {
          setVerified(current)
        }
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [current, image.sha256])
  return current && verified === current ? (
    <NativeChatMarkdownImage src={current} alt={alt} />
  ) : (
    <span>{alt}</span>
  )
}

export function receiptImages(
  rows: readonly Delivery[],
  room: string,
  turn: BotGroupTurn,
  files: NativeChatFileLinkContext
) {
  const opener = {
    resolvePath: (href: string) => resolveNativeChatFileLink(href, files)?.absolutePath ?? null
  }
  const sources = rows.flatMap((row) =>
    row.imageSources && receiptWorkingFile(row, room, turn, opener)
      ? row.imageSources.filter((s) => s.person === turn.botId && s.operation === turn.operationId)
      : []
  )
  if (!sources.length) {
    return undefined
  }
  return (src: string, alt?: string) => {
    const route = routeNativeChatHref(src)
    if (route.kind !== 'file') {
      return undefined
    }
    const original = key(route.pathText)
    if (!deliveryLinks(turn).some((link) => key(link.path) === original)) {
      return undefined
    }
    const digest = bytesToHex(sha256(new TextEncoder().encode(original)))
    const [image, ...others] = sources.filter((item) => item.sourceSha256 === digest)
    if (!image) {
      return undefined
    }
    const label = alt?.trim() || basename(route.pathText)
    return others.length || !image.path ? (
      <span>{label}</span>
    ) : (
      <ReceiptImage key={JSON.stringify([image.path, image.sha256])} image={image} alt={label} />
    )
  }
}

export function useReceiptImages(room: string | null) {
  const deliveries = useDeskEditions()
  return useMemo(() => {
    if (!room) {
      return null
    }
    // Do not race the first cabinet read on a cold launch.
    if (!deliveries) {
      return () => (src: string, alt?: string) => {
        const route = routeNativeChatHref(src)
        return route.kind === 'file' ? <span>{alt || basename(route.pathText)}</span> : undefined
      }
    }
    const rows = deliveries.filter((row) => row.room === room && row.imageSources?.length)
    return rows.length
      ? (turn: BotGroupTurn, files: NativeChatFileLinkContext) =>
          receiptImages(rows, room, turn, files)
      : null
  }, [room, deliveries])
}
