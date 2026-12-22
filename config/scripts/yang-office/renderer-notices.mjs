import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { parseAllDocuments } from 'yaml'

const root = resolve(import.meta.dirname, '../../..')
const target = join(root, 'docs/readme/yang-office-renderer-licenses.txt')
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()
const scene = join(root, 'resources/yang/scene/NOTICE.txt')

function collect(dir, name, version, snapshots, entries) {
  const req = createRequire(join(dir, 'package.json'))
  const paths = req.resolve.paths(name).map((folder) => join(folder, name, 'package.json'))
  const manifest = realpathSync(paths.find((p) => existsSync(p)))
  const pkg = JSON.parse(read(manifest))
  assert.equal(pkg.name, name)
  assert.equal(pkg.version, version, `Renderer installation differs from lockfile for ${name}`)
  const id = `${name}@${pkg.version}`
  assert(snapshots[id], `Missing lockfile snapshot for ${id}`)
  if (entries.has(id)) {
    return
  }
  const folder = dirname(manifest)
  const license = ['LICENSE', 'License', 'LICENSE.md', 'LICENSE.txt']
    .map((f) => join(folder, f))
    .find((p) => existsSync(p))
  if (license) {
    entries.set(id, `${id}\n${pkg.license}\n${read(license)}`)
  } else {
    // The published colord package omits the license file. Reuse the renderer attribution.
    assert.equal(id, '@pixi/colord@2.9.6')
    assert.equal(pkg.license, 'MIT')
    const section = read(scene)
      .split('\n\n\n')
      .find((block) => block.trim().startsWith(`${id}\n`))
    assert(
      section?.includes('Permission is hereby granted') && section.includes('THE SOFTWARE.'),
      'Missing colord attribution'
    )
    entries.set(id, section.trim())
  }
  for (const dependency of Object.keys(pkg.dependencies ?? {})) {
    collect(folder, dependency, snapshots[id].dependencies?.[dependency], snapshots, entries)
  }
}

export function checkRendererNotices(write = false) {
  // pnpm 12 puts its own tool dependencies in a separate YAML document.
  const documents = parseAllDocuments(read(join(root, 'pnpm-lock.yaml')))
  const lock = documents.find(
    (doc) =>
      doc.hasIn(['importers', '.', 'devDependencies', 'pixi.js']) ||
      doc.hasIn(['importers', '.', 'dependencies', 'pixi.js'])
  )
  assert(lock && !lock.errors.length, 'Missing renderer lockfile')
  const { importers, snapshots } = lock.toJS()
  const importer = importers['.']
  const pixi = importer.devDependencies?.['pixi.js'] ?? importer.dependencies?.['pixi.js']
  const entries = new Map()
  collect(root, 'pixi.js', pixi.version, snapshots, entries)
  const contents = `Yang Office | PixiJS and its installed dependency tree\n\n${[...entries.keys()]
    .sort()
    .map((id) => entries.get(id))
    .join('\n\n\n')}\n`
  const original = read(scene)
  const [intro, ...notices] = original.split(/(?=^\S+@\d+\.\d+\.\d+\s*$)/m)
  assert(
    notices.length && intro.includes('LICENSE-PixiJS.txt'),
    'Missing scene dependency attribution'
  )
  const updated = notices.map((section) => {
    const header = section.split('\n')[0]
    const prefix = header.slice(0, header.lastIndexOf('@') + 1)
    const matches = [...entries.keys()].filter((key) => key.startsWith(prefix))
    assert.equal(matches.length, 1, `Unknown scene attribution ${header}`)
    return entries.get(matches[0])
  })
  const expected =
    intro.replace(/PixiJS \d+\.\d+\.\d+/, `PixiJS ${pixi.version}`) + updated.join('\n\n\n')
  if (write && expected !== original) {
    writeFileSync(scene, `${expected}\n`)
  }
  assert(
    read(scene) === expected,
    'Review the installed versions and refresh scene NOTICE with --write'
  )
  if (write && read(target) !== contents.trim()) {
    writeFileSync(target, contents)
  }
  assert(
    read(target) === contents.trim(),
    'Review renderer dependency changes and refresh the notice with --write'
  )
  return entries.size
}
if (import.meta.main) {
  console.log('Renderer notices checked:', checkRendererNotices(process.argv.includes('--write')))
}
