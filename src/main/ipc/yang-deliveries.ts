import { isUtf8 } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { shell } from 'electron'
import { z } from 'zod'
import {
  DELIVERY_USE_MAX,
  DeliverySource,
  deliveryTextKind,
  type Delivery
} from '../../shared/yang-deliveries'
import {
  openAuthorizedDocPreviewTarget,
  DOC_PREVIEW_MAX_TEXT_BYTES
} from '../../shared/document-preview/doc-preview-file-access'
import { readNodeFileHandleWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { decodeTextWithByteOrderMark } from '../../shared/text/byte-order-mark'
import { formatNativeChatFileReference } from '../../shared/native-chat/input/composer/agent-image-paste'
import { assertRasterImagePreviewWithinLimits } from '../../shared/file-preview/raster-image-preview-limits'
import type { Store } from '../persistence/loading-store/store'
import {
  getSystemCodexHomePath,
  resolveOrcaManagedCodexHomePath
} from '../codex/configuration/homes/codex-home-paths'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { resolveAuthorizedPath } from './filesystem/access/filesystem-auth'
import { resolveUserNamedRegularFile } from './filesystem/access/local-file-access-resolution'
import { resolveRuntimeAuthorizedPath } from '../runtime/files/chat-scratch-file-root'

import {
  alreadyCollected,
  listVersions,
  prepareVersions,
  recordVersion
} from './yang-delivery-versions'

const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({
    action: z.literal('save'),
    source: DeliverySource,
    userSelected: z.literal(true).optional()
  }),
  z.object({ action: z.literal('adopt'), id: z.string().uuid(), value: z.boolean() }),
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
  z.object({ action: z.literal('reveal'), id: z.string().uuid() })
])

async function copyDelivery(
  store: Store,
  source: DeliverySource,
  folder: string,
  userSelected = false
): Promise<{ filename: string; bytes: number }> {
  const inline =
    source.image && /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(source.original)
  if (inline) {
    const filename = `作品.${inline[1]}`
    const data = Buffer.from(inline[2], 'base64')
    assertRasterImagePreviewWithinLimits(data, `image/${inline[1]}`)
    await writeFile(join(folder, filename), data, { flag: 'wx' })
    return { filename, bytes: data.byteLength }
  }
  if (!isAbsolute(source.original)) {
    throw new Error('原群尚未定位到本机文件。')
  }
  const homes = [getSystemCodexHomePath(), resolveOrcaManagedCodexHomePath()]
  if (process.env.CODEX_HOME) {
    homes.push(process.env.CODEX_HOME)
  }
  const accountRoot = join(getProfileUserDataPath(), 'codex-accounts')
  const { readdir } = await import('node:fs/promises')
  if (source.image) {
    for (const dir of await readdir(accountRoot, { withFileTypes: true }).catch(() => [])) {
      if (dir.isDirectory()) {
        homes.push(join(accountRoot, dir.name, 'home'))
      }
    }
  }
  const roots =
    source.image && !userSelected
      ? await Promise.all(
          homes.map((home) => realpath(join(home, 'generated_images')).catch(() => null))
        )
      : []
  // Like the conversation itself, collect files from the host's native chat folder and
  // floating workspaces. Generated images can also live in their account's image folder.
  // The visible full-path button is the same single-file gesture as opening a transcript link.
  // It never adds the file's parent to this profile's project roots.
  const authorized = userSelected
    ? await resolveUserNamedRegularFile(source.original, store)
    : await resolveRuntimeAuthorizedPath(source.original, store).catch((error) => {
        if (!source.image) {
          throw error
        }
        return resolveAuthorizedPath(source.original, store, {
          extraRoots: roots.filter((v): v is string => v !== null)
        })
      })
  const filename = basename(authorized)
  const before = await stat(authorized)
  if (!before.isFile()) {
    throw new Error('交付项需要指向文件。')
  }
  const target = join(folder, filename)
  await copyFile(authorized, target)
  const [after, snapshot] = await Promise.all([stat(authorized), stat(target)])
  if (
    before.mtimeMs !== after.mtimeMs ||
    before.size !== after.size ||
    before.ino !== after.ino ||
    before.size !== snapshot.size
  ) {
    throw new Error('文件还在修改，稍后再收。')
  }
  return { filename, bytes: snapshot.size }
}

async function readFrozenText(root: string, path: string, file: Delivery): Promise<string> {
  if (!deliveryTextKind(file.filename)) {
    throw new Error('此格式请定位留版查看。')
  }
  const { handle, canonicalTarget, stats } = await openAuthorizedDocPreviewTarget({
    boundaryPath: root,
    entryPath: path,
    targetPath: path,
    implicitRootPath: null,
    authorizedRootPaths: []
  })
  try {
    if (
      canonicalTarget !== join(await realpath(root), file.id, file.filename) ||
      stats.size !== file.bytes
    ) {
      throw new Error('这份留版已变化。')
    }
    if (stats.size > DOC_PREVIEW_MAX_TEXT_BYTES) {
      throw new Error('文件超过 10 MB，请定位留版查看。')
    }
    const { buffer } = await readNodeFileHandleWithinLimit(handle, DOC_PREVIEW_MAX_TEXT_BYTES)
    const end = await handle.stat()
    if (
      buffer.length !== file.bytes ||
      stats.size !== end.size ||
      stats.mtimeMs !== end.mtimeMs ||
      stats.ctimeMs !== end.ctimeMs
    ) {
      throw new Error('读取期间留版发生变化，请重新核对。')
    }
    const bom16 = buffer.length >= 2 && [0xfffe, 0xfeff].includes(buffer.readUInt16LE())
    const content = decodeTextWithByteOrderMark(buffer)
    if (
      content === undefined ||
      content.includes('\0') ||
      (bom16 ? buffer.length % 2 !== 0 : !isUtf8(buffer))
    ) {
      throw new Error('无法按文本读取，请定位留版查看。')
    }
    return content
  } finally {
    await handle.close()
  }
}

export async function handleDelivery(store: Store, raw: unknown): Promise<Delivery[]> {
  const request = requestSchema.parse(raw)
  const root = join(store.getProfileStorageDirectory(), 'office-deliveries')
  await mkdir(root, { recursive: true })
  const db = new DatabaseSync(join(root, 'versions.sqlite'))
  try {
    prepareVersions(db)
    if (request.action === 'save' && !alreadyCollected(db, request.source)) {
      const { source } = request
      const id = randomUUID()
      const folder = join(root, id)
      await mkdir(folder)
      let committed = false
      try {
        const { filename, bytes } = await copyDelivery(store, source, folder, request.userSelected)
        committed = await recordVersion(db, root, {
          ...source,
          id,
          filename,
          bytes,
          recorded: Date.now(),
          adopted: null
        })
      } finally {
        if (!committed) {
          await rm(folder, { recursive: true, force: true })
        }
      }
    }
    if (request.action === 'adopt') {
      const result = request.value
        ? db
            .prepare('UPDATE delivery SET adopted=COALESCE(adopted, ?) WHERE id=?')
            .run(Date.now(), request.id)
        : db.prepare('UPDATE delivery SET adopted=NULL,useNote=NULL WHERE id=?').run(request.id)
      if (!result.changes) {
        throw new Error('没有找到这一版。')
      }
    }
    if (request.action === 'useNote') {
      // A delayed edit cannot restore a revoked use or overwrite another surface's newer edit.
      const result = db
        .prepare('UPDATE delivery SET useNote=? WHERE id=? AND adopted=? AND useNote IS ?')
        .run(request.value || null, request.id, request.adopted, request.previous)
      if (!result.changes) {
        throw new Error('这版的采用记录已变化，请重新核对。')
      }
    }
    let preview: string | undefined
    if (
      request.action === 'reveal' ||
      request.action === 'preview' ||
      request.action === 'reference'
    ) {
      const file = db
        .prepare(
          "SELECT id,room,operation,person,author,'' AS original,filename,bytes,recorded,adopted,useNote FROM delivery WHERE id=?"
        )
        .get(request.id) as Delivery | undefined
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
      if (request.action === 'preview' && request.textInRoom !== undefined) {
        if (file.room !== request.textInRoom) {
          throw new Error('这份留版不属于当前话题。')
        }
        return [{ ...file, previewText: await readFrozenText(root, path, file) }]
      }
      if (request.action === 'reference') {
        if (file.room !== request.room || file.bytes !== info.size) {
          throw new Error('这份留版已变化或不属于当前话题。')
        }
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
        assertRasterImagePreviewWithinLimits(bytes, `image/${type}`)
        preview = `data:image/${type};base64,${bytes.toString('base64')}`
      }
    }
    const deliveries = listVersions(db)
    if (request.action === 'preview') {
      return deliveries.filter((row) => row.id === request.id).map((row) => ({ ...row, preview }))
    }
    return deliveries
  } finally {
    db.close()
  }
}
