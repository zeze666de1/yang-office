import { copyFile, realpath, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { DeliverySource } from '../../shared/yang-deliveries'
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

export async function deliveryDirectories(store: Store, paths: string[]) {
  // Markdown links can name a folder without a final slash. Only a positive stat under
  // automatic pickup's own roots counts. Do not borrow the owner's single-file gesture.
  const directories: string[] = []
  for (const path of new Set(paths)) {
    if (!isAbsolute(path)) {
      continue
    }
    try {
      const authorized = await resolveRuntimeAuthorizedPath(path, store)
      if ((await stat(authorized)).isDirectory()) {
        directories.push(path)
      }
    } catch {
      // A delayed write or denied path still needs normal receipt handling.
    }
  }
  return { directories }
}

export async function copyDelivery(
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
