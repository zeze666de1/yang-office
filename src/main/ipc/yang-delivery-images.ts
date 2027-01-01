import { lstat, readFile, realpath } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { isRasterImagePath } from '../../shared/file-preview/file-preview-kind'
import type { Delivery } from '../../shared/yang-deliveries'
import { fileSha256 } from '../node-runtime/pinned-runtime-materializer'
import {
  getOrcaProfileDirectory,
  getProfileUserDataPath
} from '../orca-profiles/profile-storage-paths'
import type { Store } from '../persistence/loading-store/store'
import { getLocalRepos } from './filesystem/access/filesystem-allowed-roots'
import { verifyVersion } from './yang-delivery-versions'

const importReceipt = lazyZodSchema(() => {
  const digest = z.string().regex(/^[0-9a-f]{64}$/)
  return z.object({
    version: z.literal(1),
    editionSha256: digest,
    summary: z.object({
      edition: z.object({
        id: z.uuid(),
        repoId: z.string().regex(/^[a-zA-Z0-9_-]+$/),
        sha256: digest,
        workingSha256: digest,
        imageSources: z.array(
          z.object({
            room: z.string(),
            person: z.string(),
            operation: z.string(),
            relative: z.string(),
            sourceSha256: digest,
            sha256: digest
          })
        )
      })
    })
  })
})

async function regular(path: string, expected: string) {
  const info = await lstat(path)
  return info.isFile() && info.nlink === 1 && (await realpath(path)) === expected
}

// Import receipts describe one selected edition. They never grant access to a project.
// The renderer still reads through chat-image and checks those very bytes before display.
export async function attachReceiptImages(store: Store, root: string, rows: Delivery[]) {
  if (
    !rows.length ||
    root !== join(getOrcaProfileDirectory('local-default'), 'office-deliveries')
  ) {
    return rows
  }
  try {
    const profile = getProfileUserDataPath()
    const file = join(profile, 'yang-office-import', 'receipt.json')
    const canonical = await realpath(profile)
    if (!(await regular(file, join(canonical, 'yang-office-import', 'receipt.json')))) {
      return rows
    }
    const parsed = importReceipt.safeParse(JSON.parse(await readFile(file, 'utf8')))
    if (!parsed.success) {
      return rows
    }
    const edition = parsed.data.summary.edition
    const row = rows.find((r) => r.id === edition.id)
    if (!row || row.sha256 !== edition.sha256 || row.sha256 !== edition.workingSha256) {
      return rows
    }
    const project = join(profile, 'project-roots', edition.repoId)
    const registered = getLocalRepos(store).some(
      (r) =>
        r.kind === 'folder' &&
        r.id === edition.repoId &&
        isAbsolute(r.path) &&
        relative(project, r.path) === ''
    )
    const physical = join(canonical, 'project-roots', edition.repoId)
    const draft = relative(project, row.original)
    const matches = edition.imageSources.filter(
      (item) =>
        item.room === row.room &&
        [row, ...(row.relays ?? [])].some(
          (ref) =>
            ref.person === item.person &&
            ref.operation === item.operation &&
            (ref.original === undefined || ref.original === row.original)
        )
    )
    if (!matches.length) {
      return rows
    }
    row.imageSources = matches.map(({ person, operation, sourceSha256, sha256 }) => ({
      person,
      operation,
      sourceSha256,
      sha256,
      path: null
    }))
    if (
      !registered ||
      !draft ||
      draft.startsWith(`..${sep}`) ||
      join(project, draft) !== row.original ||
      basename(draft) !== row.filename
    ) {
      return rows
    }
    await verifyVersion(root, row)
    if (
      !(await regular(row.original, join(physical, draft))) ||
      (await fileSha256(row.original)) !== row.sha256
    ) {
      return rows
    }
    for (const [i, item] of matches.entries()) {
      if (
        item.relative.split('/').some((p) => !p || p === '.' || p === '..' || /[:\\\0]/.test(p))
      ) {
        continue
      }
      const path = join(project, item.relative)
      if (
        isRasterImagePath(path) &&
        (await regular(path, join(physical, item.relative)).catch(() => false))
      ) {
        row.imageSources[i].path = path
      }
    }
  } catch {
    // A missing or changed optional import must not take the cabinet offline.
  }
  return rows
}
