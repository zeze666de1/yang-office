import { randomUUID } from 'node:crypto'
import { fileSha256 } from '../node-runtime/pinned-runtime-materializer'
import { copyFile, mkdir, readFile, realpath, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { shell } from 'electron'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { canReuse } from '../../shared/yang-crew'
import {
  DELIVERY_PATH_BATCH,
  DELIVERY_USE_MAX,
  DeliverySource,
  type Delivery,
  type DeliveryDirectories,
  type DeliveryRequest
} from '../../shared/yang-deliveries'
import { readFrozenText } from './yang-delivery-text'
import { formatNativeChatFileReference } from '../../shared/native-chat/input/composer/agent-image-paste'
import { assertRasterImagePreviewWithinLimits } from '../../shared/file-preview/raster-image-preview-limits'
import type { Store } from '../persistence/loading-store/store'
import { copyDelivery, deliveryDirectories } from './yang-delivery-files'
import { deliveryQuery } from './yang-delivery-worker'
import { attachReceiptImages } from './yang-delivery-images'
import { listVersions, recordMention, recordVersion, verifyVersion } from './yang-delivery-versions'

const requestSchema = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.object({ action: z.literal('list') }),
    z.strictObject({
      action: z.literal('directories'),
      paths: z.array(z.string().min(1)).max(DELIVERY_PATH_BATCH)
    }),
    z.object({
      action: z.literal('save'),
      source: DeliverySource,
      userSelected: z.literal(true).optional()
    }),
    z.object({ action: z.literal('adopt'), id: z.string().uuid(), value: z.boolean() }),
    z.strictObject({
      action: z.literal('reuse'),
      id: z.uuid(),
      sourceId: z.uuid(),
      sourceAdopted: z.number().int().positive(),
      targetAdopted: z.number().int().positive(),
      previous: z.uuid().nullable(),
      change: z
        .string()
        .max(DELIVERY_USE_MAX)
        .regex(/^[^\r\n\u2028\u2029]*$/u)
        .trim()
        .min(1)
        .nullable()
    }),
    z.object({
      action: z.literal('useNote'),
      id: z.string().uuid(),
      adopted: z.number().int().positive(),
      previous: z.string().max(DELIVERY_USE_MAX).nullable(),
      value: z
        .string()
        .max(DELIVERY_USE_MAX)
        .regex(/^[^\r\n\u2028\u2029]*$/u)
        .trim()
    }),
    z.object({
      action: z.literal('preview'),
      id: z.string().uuid(),
      textInRoom: z.string().min(1).optional()
    }),
    z.object({ action: z.literal('reference'), id: z.string().uuid(), room: z.string().min(1) }),
    z.object({ action: z.literal('reveal'), id: z.string().uuid() }),
    z.strictObject({ action: z.literal('reviewLegacy'), id: z.uuid(), room: z.string().min(1) }),
    z.strictObject({
      action: z.literal('retainLegacy'),
      id: z.uuid(),
      room: z.string().min(1),
      digest: z.string().regex(/^[a-f0-9]{64}$/)
    })
  ])
)

async function saveVersion(
  store: Store,
  root: string,
  { source, userSelected }: Extract<DeliveryRequest, { action: 'save' }>
) {
  const probe = await deliveryQuery(root, { action: 'probe', source })
  if (probe.collected || (await recordMention(root, source))) {
    return
  }
  await retainCopy(root, source, probe.latest, (folder) =>
    copyDelivery(store, source, folder, userSelected)
  )
}

async function retainCopy(
  root: string,
  source: DeliverySource,
  latest: Parameters<typeof recordVersion>[2],
  copy: (folder: string) => Promise<{ filename: string; bytes: number; sha256?: string }>
) {
  const id = randomUUID()
  const folder = join(root, id)
  await mkdir(folder)
  let retained = false
  try {
    const row = { ...source, ...(await copy(folder)), id, recorded: Date.now(), adopted: null }
    try {
      retained = await recordVersion(root, row, latest)
    } catch (error) {
      // A worker can exit after COMMIT but before replying. Never remove a possibly committed copy.
      retained = true
      retained = !!(await deliveryQuery(root, { action: 'find', id }))
      throw error
    }
  } finally {
    if (!retained) {
      await rm(folder, { recursive: true, force: true })
    }
  }
}

export async function handleDelivery(
  store: Store,
  raw: unknown
): Promise<Delivery[] | DeliveryDirectories> {
  const request = requestSchema.parse(raw)
  if (request.action === 'directories') {
    return deliveryDirectories(store, request.paths)
  }
  const root = join(store.getProfileStorageDirectory(), 'office-deliveries')
  await mkdir(root, { recursive: true })
  if (request.action === 'save') {
    await saveVersion(store, root, request)
  }
  if (request.action === 'adopt' && request.value) {
    const file = await deliveryQuery(root, { action: 'find', id: request.id })
    if (!file) {
      throw new Error('没有找到这一版。')
    }
    await verifyVersion(root, file)
  }
  if (request.action === 'adopt' && !(await deliveryQuery(root, request))) {
    throw new Error('没有找到这一版。')
  }
  // A delayed edit cannot restore a revoked use or overwrite another surface's newer edit.
  if (request.action === 'useNote' && !(await deliveryQuery(root, request))) {
    throw new Error('这版的采用记录已变化，请重新核对。')
  }
  if (request.action === 'reuse') {
    const [from, to] = await Promise.all([
      deliveryQuery(root, { action: 'find', id: request.sourceId }),
      deliveryQuery(root, { action: 'find', id: request.id })
    ])
    if (!from || !to || !canReuse(from, to)) {
      throw new Error('请选择原版采用后，另一回合交付且已采用的成果。')
    }
    if (request.change !== null) {
      await Promise.all([verifyVersion(root, from), verifyVersion(root, to)])
    }
    if (!(await deliveryQuery(root, { ...request, receipt: randomUUID() }))) {
      throw new Error('采用或复用记录已变化，请重新核对。')
    }
  }
  let preview: string | undefined
  if (
    request.action === 'reveal' ||
    request.action === 'reviewLegacy' ||
    request.action === 'retainLegacy' ||
    request.action === 'preview' ||
    request.action === 'reference'
  ) {
    const file = await deliveryQuery(root, { action: 'find', id: request.id })
    if (!file || typeof file.filename !== 'string' || basename(file.filename) !== file.filename) {
      throw new Error('没有找到这一版。')
    }
    const path = join(root, request.id, file.filename)
    const info = await stat(path)
    if (
      !info.isFile() ||
      (await realpath(path)) !== join(await realpath(root), request.id, file.filename)
    ) {
      throw new Error('文件已不在交付柜。')
    }
    if (request.action === 'reviewLegacy' || request.action === 'retainLegacy') {
      if (file.room !== request.room || file.sha256 || file.bytes !== info.size) {
        throw new Error('请在原话题核对未校验的旧留版。')
      }
      if (request.action === 'reviewLegacy') {
        const reviewDigest = await fileSha256(path)
        if (!reviewDigest) {
          throw new Error('无法读取这一版。')
        }
        return [{ ...file, integrity: 'legacy', reviewDigest }]
      }
      // Same original turn, separate edition. No adoption, use, links or legacy trust carry over.
      const source = {
        person: file.person,
        author: file.author,
        room: file.room,
        original: path,
        operation: `${file.operation}#review-${file.id}-${request.digest}`
      }
      const probe = await deliveryQuery(root, { action: 'probe', source })
      if (!probe.collected) {
        await retainCopy(root, source, probe.latest, async (folder) => {
          await copyFile(path, join(folder, file.filename))
          return { filename: file.filename, bytes: file.bytes, sha256: request.digest }
        })
      }
      return attachReceiptImages(store, root, await listVersions(root))
    }
    if (request.action === 'preview' && request.textInRoom !== undefined) {
      if (file.room !== request.textInRoom) {
        throw new Error('这份留版不属于当前话题。')
      }
      return [await readFrozenText(root, path, file)]
    }
    if (request.action === 'reference') {
      if (file.room !== request.room || file.bytes !== info.size) {
        throw new Error('这份留版已变化或不属于当前话题。')
      }
      await verifyVersion(root, file)
      return [{ ...file, fileReference: formatNativeChatFileReference(path) }]
    }
    if (request.action === 'reveal') {
      shell.showItemInFolder(path)
    } else {
      const type = extname(path).slice(1).toLowerCase().replace(/^jpg$/, 'jpeg')
      if (!['png', 'jpeg', 'webp', 'gif'].includes(type) || info.size > 20 * 1024 * 1024) {
        throw new Error('此文件请用「定位这一版」查看。')
      }
      const bytes = await readFile(path)
      await verifyVersion(root, file, bytes)
      assertRasterImagePreviewWithinLimits(bytes, `image/${type}`)
      preview = `data:image/${type};base64,${bytes.toString('base64')}`
    }
  }
  const deliveries = await listVersions(root)
  if (request.action === 'preview') {
    return deliveries.filter((row) => row.id === request.id).map((row) => ({ ...row, preview }))
  }
  return attachReceiptImages(store, root, deliveries)
}
