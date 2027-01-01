'use strict'
const { createHash } = require('node:crypto')
const { join, relative, dirname, sep } = require('node:path')
const { existsSync } = require('node:fs')
const { directory, localAbsolute, readJSON } = require('./profile-files.cjs')
const {
  relativePathInsideRoot,
  normalizeRuntimePathForComparison: key
} = require('../../../src/shared/file-access/cross-platform-path.ts')

// Only use a previous receipt to narrow matches. It cannot authorize a path or supply a turn.
function inherited(source, row, repo) {
  const folder = join(source, 'yang-office-import')
  if (!existsSync(folder)) {
    return
  }
  const file = join(directory(folder), 'receipt.json')
  if (!existsSync(file)) {
    return
  }
  const prior = readJSON(file).summary?.edition
  if (prior?.id !== row.id || !Object.hasOwn(prior, 'imageSources')) {
    return
  }
  if (
    prior.repoId !== repo.id ||
    prior.sha256 !== row.sha256 ||
    prior.workingSha256 !== row.sha256 ||
    !Array.isArray(prior.imageSources)
  ) {
    return []
  }
  return prior.imageSources
}

function corroborates(a, b) {
  return (
    a.room === b.room &&
    a.operation === b.operation &&
    a.person === b.person &&
    a.sourceSha256 === b.sourceSha256 &&
    a.relative === b.relative &&
    a.sha256 === b.sha256
  )
}

// Compare strings only. No historical URL or inferred old project root is opened or stored.
function imageSources({ row, repo, registered, managed, prior, refs, images }) {
  const name = relativePathInsideRoot(key(repo.path), key(row.original))
  if (!name) {
    return []
  }
  const suffix = `/${name}`
  const turns = refs.map(({ links, ...ref }) => {
    const paths = new Set(
      links
        .filter(({ path }) => localAbsolute(path) && !/(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(path))
        .map(({ path }) => key(path))
    )
    const docs = [...paths].filter((path) => path.endsWith(suffix))
    return { ref, paths, doc: docs.length === 1 ? docs[0] : undefined }
  })
  const [author, ...relays] = turns
  const doc = author.doc
  if (!doc) {
    return []
  }
  // Older imports rewrote the registered root. Require independent references to the
  // very same document in that group, including every component below the project.
  if (doc !== key(row.original)) {
    if (!managed) {
      return []
    }
    const paired =
      registered && relays.some((t) => t.ref.person !== author.ref.person && t.doc === doc)
    if (!prior && !paired) {
      return []
    }
  }

  const byAddress = new Map()
  for (const { file, sha256 } of images) {
    const address = key(join(dirname(doc), relative(dirname(row.original), file)))
    byAddress.set(
      address,
      byAddress.has(address)
        ? null
        : { relative: relative(repo.path, file).split(sep).join('/'), sha256 }
    )
  }
  const results = []
  for (const turn of turns) {
    if (turn.doc !== doc) {
      continue
    }
    for (const path of turn.paths) {
      const image = byAddress.get(path)
      if (!image) {
        continue
      }
      const item = {
        ...turn.ref,
        sourceSha256: createHash('sha256').update(path).digest('hex'),
        ...image
      }
      if (!prior || prior.some((old) => corroborates(old, item))) {
        results.push(item)
      }
    }
  }
  return results
}

module.exports = { imageSources, inherited }
