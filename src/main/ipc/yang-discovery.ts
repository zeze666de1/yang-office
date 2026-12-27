import { createHash, randomUUID } from 'node:crypto'
import { lstat, realpath, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { z } from 'zod'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { renameFileWithWindowsRetryAsync } from '../../shared/file-write/windows-retry-file-operations'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { discoveryText, type DiscoveryResult } from '../../shared/yang-discovery'
import { beijingDay } from '../../shared/yang-history'
import { linkWithoutReplacing } from '../filesystem/link-without-replacing'
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../filesystem/local-file-io/local-regular-file-read'
import type { Store } from '../persistence/loading-store/store'
import {
  isDeviceNamespacePath,
  isNetworkSharePath
} from './filesystem/access/automatic-load-path-text'

const requestSchema = lazyZodSchema(() =>
  z.union([
    z.strictObject({ action: z.enum(['read', 'pick', 'forget']) }),
    z.strictObject({ action: z.literal('reveal'), version: z.string().regex(/^[a-f0-9]{64}$/) })
  ])
)
const sourceSchema = lazyZodSchema(() =>
  z.strictObject({ directory: z.string().min(1).nullable() })
)
const MAX_ISSUE = 1024 * 1024

// The profile preference is the grant. The renderer never supplies or receives a path.
async function regularText(path: string, limit: number) {
  const expected = await lstat(path)
  if (!expected.isFile() || expected.nlink !== 1 || (await realpath(path)) !== path) {
    throw new Error('Not a local issue')
  }
  const { handle, stats } = await openLocalRegularFile(path)
  try {
    if (stats.ino !== expected.ino || stats.dev !== expected.dev || stats.nlink !== 1) {
      throw new Error('Source changed')
    }
    if (stats.size > limit) {
      return null
    }
    const bytes = await readLocalFileBounded(handle, limit, stats.size)
    const after = await handle.stat()
    if (
      stats.size !== bytes.length ||
      stats.mtimeMs !== after.mtimeMs ||
      stats.ctimeMs !== after.ctimeMs
    ) {
      throw new Error('Source changed')
    }
    return {
      raw: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
      modified: stats.mtimeMs
    }
  } finally {
    await handle.close()
  }
}

async function preference(path: string) {
  try {
    const contents = await regularText(path, 16 * 1024)
    if (!contents) {
      throw new Error('Unreadable source preference')
    }
    return contents.raw
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

const preferenceWrites = new Map<string, Promise<void>>()

// The picker can stay open while another window revokes this grant. Recheck on every retry.
function updatePreference(
  path: string,
  previous: string | null,
  directory: string | null,
  sameProfile: () => boolean
) {
  return runKeyedSerializedOperation(preferenceWrites, path, async () => {
    const temp = `${path}.${randomUUID()}.tmp`
    try {
      await writeFile(temp, JSON.stringify({ directory }), { flag: 'wx', mode: 0o600, flush: true })
      if (previous === null) {
        return sameProfile() && (await linkWithoutReplacing(temp, path))
      }
      return await renameFileWithWindowsRetryAsync(
        temp,
        path,
        async () => (await preference(path)) === previous && sameProfile()
      )
    } finally {
      await rm(temp, { force: true }).catch(() => undefined)
    }
  })
}

async function localDirectory(folder: string) {
  if (
    !isAbsolute(folder) ||
    isDeviceNamespacePath(folder) ||
    isNetworkSharePath(folder) ||
    /^[\\/]{2}/.test(folder)
  ) {
    throw new Error('Only local directories')
  }
  const root = resolve(folder)
  if (!(await lstat(root)).isDirectory() || (await realpath(root)) !== root) {
    throw new Error('Directory unavailable')
  }
  return root
}

async function pickDirectory() {
  const { showSingleFlightOpenDialog } = await import('./dialogs/single-flight-open-dialog')
  const { BrowserWindow } = await import('electron')
  const selected = await showSingleFlightOpenDialog(
    {
      title: '选择存放每日简报的文件夹',
      properties: ['openDirectory']
    },
    BrowserWindow.getFocusedWindow()
  )
  return selected.canceled || !selected.filePaths[0] ? null : localDirectory(selected.filePaths[0])
}

async function loadToday(
  root: string,
  stillGranted: () => Promise<boolean>,
  reveal?: string
): Promise<DiscoveryResult> {
  const day = beijingDay(Date.now())
  const path = join(root, `${day}.md`)
  let data
  try {
    data = await regularText(path, MAX_ISSUE)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { status: 'missing' }
    }
    throw error
  }
  if (!data) {
    return { status: 'large' }
  }
  const { raw, modified } = data
  if (!raw.trim()) {
    return { status: 'empty' }
  }
  const version = createHash('sha256').update(path).update('\0').update(raw).digest('hex')
  if (beijingDay(Date.now()) !== day || !(await stillGranted())) {
    return { status: 'changed' }
  }
  if (reveal) {
    if (reveal !== version) {
      return { status: 'changed' }
    }
    const { shell } = await import('electron')
    if (!(await stillGranted()) || beijingDay(Date.now()) !== day) {
      return { status: 'changed' }
    }
    shell.showItemInFolder(path)
  }
  return {
    status: 'ready',
    day,
    modified,
    version,
    text: discoveryText(raw.replace(/^\uFEFF/, ''))
  }
}

export async function handleDiscovery(store: Store, raw: unknown): Promise<DiscoveryResult> {
  try {
    const request = requestSchema.parse(raw)
    const profile = store.getProfileStorageDirectory()
    const path = join(await realpath(profile), 'yang-discovery.json')
    const previous = await preference(path)
    let directory: string | null
    if (request.action === 'pick' || request.action === 'forget') {
      directory = request.action === 'pick' ? await pickDirectory() : null
      if (request.action === 'pick' && !directory) {
        return { status: 'canceled' }
      }
      const sameProfile = () => profile === store.getProfileStorageDirectory()
      if (
        !sameProfile() ||
        !(await updatePreference(path, previous, directory, sameProfile)) ||
        !sameProfile()
      ) {
        return { status: 'changed' }
      }
    } else {
      directory = previous
        ? sourceSchema.parse(JSON.parse(previous.replace(/^\uFEFF/, ''))).directory
        : null
    }
    if (!directory) {
      return { status: 'unlinked' }
    }
    const expected = request.action === 'pick' ? JSON.stringify({ directory }) : previous
    const result = await loadToday(
      await localDirectory(directory),
      async () =>
        (await preference(path)) === expected && profile === store.getProfileStorageDirectory(),
      request.action === 'reveal' ? request.version : undefined
    )
    return profile === store.getProfileStorageDirectory() ? result : { status: 'changed' }
  } catch {
    return { status: 'unavailable' }
  }
}
