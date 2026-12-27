import { createHash } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { basename, isAbsolute, join, normalize, parse, relative, sep } from 'node:path'
import { shell } from 'electron'
import { deliveryLinks } from '../../shared/yang-delivery-links'
import { toWindowsHostDrivePath } from '../../shared/file-links/file-uri-path'
import { normalizeRuntimePathForLocalPlatform } from '../../shared/file-access/cross-platform-path'
import {
  isDescendantOrEqualExact,
  isPathAbsentError
} from '../filesystem/local-file-io/filesystem-path-containment'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  historyPage,
  HistoryReference,
  sameHistoryOriginal,
  visibleHistory,
  HistoryRequest,
  type HistoryRow,
  type HistoryFile,
  type HistoryFileIntent,
  type HistoryResult
} from '../../shared/yang-history'
import { readStreamedSessionDocument } from '../ai-vault/transcripts/session-document-stream'
import { openLocalRegularFile } from '../filesystem/local-file-io/local-regular-file-read'
import {
  getOrcaProfileDirectory,
  getProfileUserDataPath
} from '../orca-profiles/profile-storage-paths'
import type { Store } from '../persistence/loading-store/store'

const chatSchema = lazyZodSchema(() =>
  z.object({ botId: z.string(), messages: z.array(z.unknown()) })
)

function localPath(raw: string, root: string) {
  const path = toWindowsHostDrivePath(raw, root, root)
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || path.includes('\0')) {
    return
  }
  if (
    process.platform === 'win32' &&
    (!/^[a-z]:[\\/]/i.test(path) ||
      path
        .slice(3)
        .split(/[\\/]/)
        .some(
          (s) => !s || /[.: ]$|[:*?"<>|]|^(?:con|aux|nul|prn|(?:com|lpt)[0-9])(?:\.|$)/i.test(s)
        ))
  ) {
    return
  }
  const file = normalize(path)
  if (
    isDescendantOrEqualExact(file, root) ||
    /^(?:(?:AGENTS|CLAUDE|SOUL|MEMORY|USER|IDENTITY|TOOLS|HEARTBEAT)\.md|bot\.json)$/i.test(
      basename(file)
    ) ||
    /[\\/](?:\.orca(?:-[a-f0-9]{8})?|\.yang-office|AppData[\\/]Roaming[\\/](?:Orca|Yang Office|yang-office-dev|orca-dev)(?:-wt)?)[\\/]/i.test(
      file
    )
  ) {
    return
  }
  return { file, key: normalizeRuntimePathForLocalPlatform(file, process.platform) }
}

// A normalized name can reject a conflict, but only a manifest spelling can grant access.
function references(raw: unknown, root: string) {
  const entries = new Map<string, HistoryReference | null>()
  const originals = new Map<string, { key: string; entry: HistoryReference }>()
  if (Array.isArray(raw)) {
    const records: unknown[] = raw
    for (const [slot, item] of records.entries()) {
      if (!item || typeof item !== 'object' || !('file' in item) || typeof item.file !== 'string') {
        continue
      }
      const path = localPath(item.file, root)
      if (!path) {
        continue
      }
      const previous = entries.get(path.key)
      const result = HistoryReference.safeParse(item)
      if (previous === null || !result.success || result.data.status === 'blocked') {
        entries.set(path.key, null)
        continue
      }
      const verified =
        result.data.resolvedPath === undefined ? path : localPath(result.data.resolvedPath, root)
      if (verified?.key !== path.key) {
        entries.set(path.key, null)
        continue
      }
      const value = { ...result.data, slot, file: verified.file }
      if (previous && !sameHistoryOriginal(previous, value)) {
        entries.set(path.key, null)
        continue
      }
      entries.set(path.key, value)
      if (!originals.has(result.data.file)) {
        originals.set(result.data.file, { key: path.key, entry: value })
      }
    }
  }
  return (row?: HistoryRow) => {
    const found = new Map<number, HistoryReference>()
    if (row?.role === 'assistant' && entries.size) {
      const seen = new Set<string>()
      for (const link of deliveryLinks({ reply: row.text })) {
        const grant = originals.get(link.path)
        if (grant && entries.get(grant.key) && !seen.has(grant.key)) {
          seen.add(grant.key)
          found.set(grant.entry.slot, grant.entry)
        }
      }
    }
    return found
  }
}

async function inspect(
  entry: HistoryReference,
  permittedNow?: () => boolean,
  intent?: HistoryFileIntent
): Promise<HistoryFile> {
  const { file, slot, bytes, sha256, status } = entry
  const item = (state: HistoryFile['state']) => ({ slot, name: basename(file), state })
  if (status === 'missing') {
    return item('missing')
  }
  if (status !== 'readable' || bytes === undefined || !sha256) {
    return item('outside')
  }
  try {
    // Check components in order so a replaced directory cannot route a lookup to a network share.
    let parent = parse(file).root
    for (const part of file.slice(parent.length).split(sep).slice(0, -1)) {
      parent = join(parent, part)
      if (!(await lstat(parent)).isDirectory()) {
        return item('blocked')
      }
    }
    const before = await lstat(file)
    if (!before.isFile() || before.nlink !== 1 || relative(await realpath(file), file)) {
      return item('blocked')
    }
    let changed = before.size !== bytes
    if (permittedNow) {
      // Hash only on an explicit request, never while paging through letters.
      if (!changed) {
        const { handle, stats } = await openLocalRegularFile(file)
        try {
          if (before.ino !== stats.ino || before.dev !== stats.dev || stats.nlink !== 1) {
            return item('blocked')
          }
          const hash = createHash('sha256')
          for await (const chunk of handle.createReadStream({ autoClose: false })) {
            hash.update(chunk)
          }
          changed = hash.digest('hex') !== sha256.toLowerCase()
        } finally {
          await handle.close()
        }
      }
      const after = await lstat(file)
      if (
        before.ino !== after.ino ||
        before.dev !== after.dev ||
        after.nlink !== 1 ||
        before.ctimeMs !== after.ctimeMs ||
        relative(await realpath(file), file) ||
        !permittedNow()
      ) {
        return item('blocked')
      }
      // A normal click can reveal only the verified original. A replacement has its own action.
      if (intent !== 'verify' && (!changed || intent === 'existing')) {
        shell.showItemInFolder(file)
        return { ...item(changed ? 'changed' : 'current'), revealed: true }
      }
    }
    return item(changed ? 'changed' : 'current')
  } catch (error) {
    return item(isPathAbsentError(error) ? 'missing' : 'blocked')
  }
}

async function answer(
  store: Store,
  rows: HistoryRow[],
  raw: unknown,
  request: HistoryRequest,
  revision: string
): Promise<HistoryResult> {
  const { window, botId } = request
  const links = references(raw, getProfileUserDataPath())
  let result: HistoryResult
  if (window?.kind === 'reveal') {
    const entry = links(rows[window.at]).get(window.slot)
    if (!entry || entry.status !== 'readable') {
      return { status: 'unavailable' }
    }
    const file = await inspect(entry, () => permitted(store, botId), window.intent)
    result = { status: 'file', botId, file }
  } else {
    result = historyPage(rows, request, revision)
    if (result.status === 'ok') {
      for (const line of result.rows) {
        const files = links(rows[line.index])
        if (files.size) {
          line.files = []
          for (const entry of files.values()) {
            line.files.push(await inspect(entry))
          }
        }
      }
    }
  }
  return permitted(store, botId) ? result : { status: 'unavailable' }
}

function permitted(store: Store, botId: string) {
  return (
    store.getProfileStorageDirectory() === getOrcaProfileDirectory('local-default') &&
    store.getBots().filter((b) => b.id === botId).length === 1
  )
}

async function readHistory(store: Store, request: HistoryRequest): Promise<HistoryResult> {
  const root = getProfileUserDataPath()
  const dir = join(root, 'yang-office-import')
  if (!(await lstat(dir)).isDirectory()) {
    return { status: 'invalid' }
  }
  const path = join(dir, 'history.json')
  const before = await lstat(path)
  if (
    !before.isFile() ||
    before.nlink !== 1 ||
    (await realpath(path)) !== join(await realpath(root), 'yang-office-import', 'history.json')
  ) {
    return { status: 'invalid' }
  }

  const { handle, stats } = await openLocalRegularFile(path)
  try {
    if (before.ino !== stats.ino || before.dev !== stats.dev || stats.nlink !== 1) {
      return { status: 'changed' }
    }
    const revision = [stats.ino, stats.size, stats.mtimeMs, stats.ctimeMs].join('-')
    if (request.revision && request.revision !== revision) {
      return { status: 'changed' }
    }
    // Discard group messages. Only the selected chat can match the local reference list.
    const parsed = await readStreamedSessionDocument({
      bytes: handle.createReadStream({ autoClose: false }),
      arrayKey: 'chats',
      fields: ['format', 'files'],
      objectFields: { summary: ['journalAvailable'] },
      create: (): { rows?: HistoryRow[] } => ({}),
      consume(state, item) {
        const entry = chatSchema.parse(item)
        if (entry.botId === request.botId) {
          if (state.rows) {
            throw new Error('重复员工')
          }
          state.rows = visibleHistory(entry.messages)
        }
      }
    })
    const after = await lstat(path)
    if (
      stats.ino !== after.ino ||
      stats.dev !== after.dev ||
      stats.size !== after.size ||
      stats.mtimeMs !== after.mtimeMs ||
      stats.ctimeMs !== after.ctimeMs ||
      after.nlink !== 1
    ) {
      return { status: 'changed' }
    }
    if (!permitted(store, request.botId)) {
      return { status: 'unavailable' }
    }
    if (parsed?.record.format !== 'yang-office-history-v1') {
      return { status: 'invalid' }
    }
    const summary = z.object({ journalAvailable: z.boolean() }).parse(parsed.record.summary)
    return summary.journalAvailable
      ? await answer(store, parsed.state.rows ?? [], parsed.record.files, request, revision)
      : { status: 'no-journal' }
  } finally {
    await handle.close()
  }
}

// The caller authenticates the main renderer. Neither a file name nor a session ID comes from IPC.
export async function handleHistory(store: Store, raw: unknown): Promise<HistoryResult> {
  const request = HistoryRequest.safeParse(raw)
  if (!request.success || !permitted(store, request.data.botId)) {
    return { status: 'unavailable' }
  }
  try {
    return await readHistory(store, request.data)
  } catch (error) {
    // Parser errors can quote private text. Don't send, log or persist exception details.
    return { status: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'invalid' }
  }
}
