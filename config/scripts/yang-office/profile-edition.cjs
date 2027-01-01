'use strict'
const fs = require('node:fs')
const { basename, join, relative, resolve, dirname } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { MessageChannel } = require('node:worker_threads')
const {
  check,
  child,
  directory,
  digest,
  inventory,
  localAbsolute,
  offlineDatabase,
  overlaps
} = require('./profile-files.cjs')
const { imageSources, inherited } = require('./profile-edition-images.cjs')
const { fileEvidence } = require('./history.cjs')
const { deliveryLinks } = require('../../../src/shared/yang-delivery-links.ts')
const { deliveryTextKind } = require('../../../src/shared/yang-deliveries.ts')
const { isRasterImagePath } = require('../../../src/shared/file-preview/file-preview-kind.ts')
const {
  getProjectIdentityKey
} = require('../../../src/shared/project/host-setup/project-host-setup-projection.ts')
const {
  resolveImageAbsolutePath
} = require('../../../src/renderer/src/components/editor/markdown/link-routing/markdown-preview-links.ts')
const { verifyVersion } = require('../../../src/main/ipc/yang-delivery-versions.ts')
const {
  DOC_PREVIEW_MAX_TEXT_BYTES
} = require('../../../src/shared/document-preview/doc-preview-file-access.ts')
const { decodeTextWithByteOrderMark } = require('../../../src/shared/text/byte-order-mark.ts')
const { deliveryQuery } = require('../../../src/main/ipc/yang-delivery-worker.ts')

const cabinet = (dir) => join(dir, 'profiles', 'local-default', 'office-deliveries')
const database = (dir) => join(dir, 'versions.sqlite')

function editionFiles(dir, edition) {
  return [
    edition,
    inventory(cabinet(dir)),
    inventory(child(join(dir, 'project-roots'), edition.repoId))
  ]
}

// The old absolute registration, never a filename or a reply URL, defines the relative path.
function localRepo(profile, original, projectId) {
  const matches = profile.repos.filter(
    (r) =>
      r.kind === 'folder' &&
      !r.connectionId &&
      localAbsolute(r.path) &&
      localAbsolute(original) &&
      overlaps(r.path, original) &&
      (!projectId || getProjectIdentityKey({ id: r.id }) === projectId)
  )
  return matches.length === 1 ? matches[0] : undefined
}

function listEditions(source, profile, readOnly) {
  const folder = cabinet(source)
  if (!fs.existsSync(folder) || !fs.existsSync(database(directory(folder)))) {
    return []
  }
  return offlineDatabase(database(folder), (file) =>
    readOnly(file, (db) =>
      db
        .prepare(
          "SELECT id,room,operation,person,author,filename,recorded,CASE WHEN original NOT LIKE 'data:%' THEN original END AS original FROM delivery ORDER BY recorded DESC,rowid DESC"
        )
        .all()
        .map(({ original, ...item }) => {
          const repo = localRepo(profile, original)
          return repo
            ? { ...item, repoId: repo.id, relativeFile: relative(repo.path, original) }
            : item
        })
    )
  )
}

function selected(db, id) {
  const row = db
    .prepare(
      'SELECT id,room,operation,person,author,original,filename,bytes,recorded,adopted,useNote,sha256 FROM delivery WHERE id=?'
    )
    .get(id)
  check(row && row.sha256 && basename(row.filename) === row.filename, 'select a sealed delivery')
  const relays = db
    .prepare(
      'SELECT edition,room,original,operation,person,author FROM delivery_relay WHERE edition=? ORDER BY rowid'
    )
    .all(id)
  return { row, relays }
}

function sourceGroup(room, row, relays) {
  const refs = []
  let group
  for (const ref of [row, ...relays]) {
    check(ref.room === row.room && ref.original === row.original, 'different relay target')
    const op = room.operations.find((o) => o.operation_id === ref.operation)
    const post = room.messages.find((m) => m.id === op?.message_id)
    const turn = post?.turns.find(
      (t) => !t.revoked && t.operationId === ref.operation && t.botId === ref.person
    )
    check(
      turn && (post.threadId ?? post.groupId) === row.room && (!group || group === post.groupId),
      'delivery does not match the original group turn'
    )
    refs.push({
      room: ref.room,
      person: ref.person,
      operation: ref.operation,
      links: deliveryLinks(turn)
    })
    group = post.groupId
  }
  return { group, refs }
}

function copy(file, root, dest, excluded) {
  const proof = fileEvidence(file, [root], excluded)
  check(proof.status === 'readable', 'missing or unsafe selected file')
  const out = join(dest, relative(root, proof.resolvedPath))
  fs.mkdirSync(dirname(out), { recursive: true })
  fs.copyFileSync(proof.resolvedPath, out, fs.constants.COPYFILE_EXCL)
  check(digest(out) === proof.sha256, 'selected file changed during copy')
  return { out, sha256: proof.sha256, bytes: proof.bytes }
}

async function writeSelected(folder, row, relays) {
  // The app worker unrefs its port. Keep a standalone CLI alive until it has
  // initialized the new cabinet with the native schema, never the source schema.
  const { port1, port2 } = new MessageChannel()
  port1.ref()
  try {
    await deliveryQuery(folder, { action: 'list' })
  } finally {
    port1.close()
    port2.close()
  }
  const db = new DatabaseSync(database(folder))
  try {
    db.exec('BEGIN')
    db.prepare(
      'INSERT INTO delivery (id,room,operation,person,author,original,filename,bytes,recorded,adopted,useNote,sha256) VALUES ($id,$room,$operation,$person,$author,$original,$filename,$bytes,$recorded,$adopted,$useNote,$sha256)'
    ).run(row)
    const add = db.prepare(
      'INSERT INTO delivery_relay (edition,room,original,operation,person,author) VALUES ($edition,$room,$original,$operation,$person,$author)'
    )
    for (const relay of relays) {
      add.run(relay)
    }
    db.exec('COMMIT')
    check(
      JSON.stringify(selected(db, row.id)) === JSON.stringify({ row, relays }),
      'delivery readback mismatch'
    )
  } finally {
    db.close()
  }
}

async function importEdition({
  id,
  source,
  work,
  stage,
  target,
  profile,
  domains,
  dir,
  room,
  readOnly,
  homesDir
}) {
  const folder = directory(cabinet(source))
  const { row, relays } = offlineDatabase(database(folder), (file) =>
    readOnly(file, (db) => selected(db, id))
  )
  const { group, refs } = sourceGroup(room, row, relays)
  const project = dir.projects.find((p) => p.groupId === group)
  const repo = localRepo(profile, row.original, project?.projectId)
  const dest = domains.repos.find((r) => r.id === repo?.id)
  check(
    dest && dest.path === child(join(target, 'project-roots'), repo.id),
    'select the original local folder project without a --projects override'
  )
  if (project?.projectSource) {
    check(
      project.projectSource.repoId === repo.id &&
        relative(project.projectSource.path, repo.path) === '',
      'wrong registered project'
    )
    project.projectSource.path = dest.path
  }
  const sealed = directory(child(folder, id))
  const saved = copy(join(sealed, row.filename), sealed, child(cabinet(stage), id))
  check(saved.sha256 === row.sha256 && saved.bytes === row.bytes, 'delivery seal mismatch')
  await verifyVersion(cabinet(stage), row)
  const base = child(join(stage, 'project-roots'), repo.id)
  const name = relative(repo.path, row.original)
  const draft = join(work, name)
  const managed = child(join(source, 'project-roots'), repo.id)
  const excluded = relative(work, managed) === '' ? [homesDir] : [homesDir, source]
  const current = copy(draft, work, base, excluded)
  check(
    relative(work, repo.path) === '' || current.sha256 === row.sha256,
    'different draft at relocated project'
  )
  const images = new Set()
  const copied = []
  if (deliveryTextKind(draft) === 'markdown') {
    check(current.bytes <= DOC_PREVIEW_MAX_TEXT_BYTES, 'working Markdown exceeds preview limit')
    const reply = decodeTextWithByteOrderMark(fs.readFileSync(current.out))
    check(reply !== undefined && !reply.includes('\0'), 'unreadable working Markdown')
    for (const { href } of deliveryLinks({ reply })) {
      if (/^(?:[\\/]|[a-z][\w+.-]*:|#)/i.test(href)) {
        continue
      }
      const image = resolveImageAbsolutePath(href, draft)
      if (image && isRasterImagePath(image)) {
        images.add(resolve(image))
      }
    }
    for (const image of images) {
      const asset = copy(image, work, base, excluded)
      copied.push({ file: join(repo.path, relative(base, asset.out)), sha256: asset.sha256 })
    }
  }
  let origins
  if (copied.length && current.sha256 === row.sha256) {
    const relocated = relative(managed, repo.path) === ''
    origins = imageSources({
      row,
      repo,
      registered: Boolean(project?.projectId),
      managed: relocated,
      prior: relocated ? inherited(source, row, repo) : undefined,
      refs,
      images: copied
    })
  }
  const original = join(dest.path, name)
  row.original = original
  for (const relay of relays) {
    relay.original = original
  }
  await writeSelected(cabinet(stage), row, relays)
  return {
    id,
    repoId: repo.id,
    relays: relays.length,
    images: images.size,
    ...(origins && { imageSources: origins }),
    sha256: row.sha256,
    workingSha256: current.sha256
  }
}

module.exports = { editionFiles, listEditions, importEdition }
