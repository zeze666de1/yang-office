import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { Store } from '../persistence/loading-store/store'
import {
  makeRepo,
  createSqliteTestStore,
  closeTestStores
} from '../persistence/persistence-test-harness'
import {
  initOrcaProfilePaths,
  getOrcaProfileDirectory
} from '../orca-profiles/profile-storage-paths'
import { invalidateAuthorizedRootsCache } from './worktrees/removal/registered-worktree-roots-cache'
import { handleDelivery } from './yang-deliveries'

const digest = (value: string) => createHash('sha256').update(value).digest('hex')

it('exposes imported pictures only for the sealed edition, matching project and exact receipt', async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'receipt-image-')))
  try {
    const project = join(home, 'project-roots', 'project')
    const dir = join(home, 'yang-office-import')
    const image = join(project, 'photos', 'a.png')
    const original = join(project, 'desk.md')
    await mkdir(join(project, 'photos'), { recursive: true })
    await mkdir(dir)
    await writeFile(image, 'first')
    await writeFile(original, '![desk](photos/a.png)')
    installFakeAppEnvironment({ getPath: () => home })
    initOrcaProfilePaths()
    invalidateAuthorizedRootsCache()
    const store = createSqliteTestStore(Store, {
      dataFile: join(getOrcaProfileDirectory('local-default'), 'data.json')
    })
    store.addRepo(makeRepo({ id: 'project', path: project, kind: 'folder' }))
    const source = { room: 'topic', operation: 'create', person: 'author', author: 'A', original }
    const relay = { ...source, person: 'reader', operation: 'forward', author: 'B' }
    await handleDelivery(store, { action: 'save', source })
    const list = async () => {
      const rows = await handleDelivery(store, { action: 'list' })
      if (!Array.isArray(rows)) {
        throw new Error('Expected editions')
      }
      expect(rows).toHaveLength(1)
      return rows[0]
    }
    await handleDelivery(store, { action: 'save', source: relay })
    const row = await list()
    expect(row.imageSources).toBeUndefined()
    const ref = {
      room: relay.room,
      person: relay.person,
      operation: relay.operation,
      sourceSha256: digest('old'),
      relative: 'photos/a.png',
      sha256: digest('first')
    }
    const edition = {
      id: row.id,
      repoId: 'project',
      sha256: row.sha256,
      workingSha256: row.sha256,
      images: 1,
      relays: 1,
      imageSources: [ref]
    }
    const receipt = join(dir, 'receipt.json')
    const update = async () => {
      await writeFile(
        receipt,
        JSON.stringify({
          version: 1,
          editionSha256: digest(JSON.stringify(edition)),
          summary: { edition }
        })
      )
      return (await list()).imageSources
    }
    expect(await update()).toEqual([
      {
        person: 'reader',
        operation: 'forward',
        path: image,
        sourceSha256: ref.sourceSha256,
        sha256: ref.sha256
      }
    ])
    for (const patch of [{ person: 'author' }, { operation: 'create' }, { room: 'elsewhere' }]) {
      edition.imageSources = [{ ...ref, ...patch }]
      expect(await update()).toBeUndefined()
    }
    edition.imageSources = [{ ...ref, relative: '../a.png' }]
    await writeFile(join(home, 'project-roots', 'a.png'), 'first')
    expect((await update())?.[0].path).toBeNull()
    edition.imageSources = [ref]
    edition.repoId = 'other'
    expect((await update())?.[0].path).toBeNull()
    edition.repoId = 'project'
    await writeFile(original, '![desk](photos/b.png)')
    expect((await update())?.[0].path).toBeNull()
    await writeFile(original, '![desk](photos/a.png)')
    await writeFile(
      join(store.getProfileStorageDirectory(), 'office-deliveries', row.id, row.filename),
      'changed'
    )
    expect((await update())?.[0].path).toBeNull()
  } finally {
    await closeTestStores()
    await rm(home, { recursive: true, force: true, maxRetries: 3 })
  }
})
