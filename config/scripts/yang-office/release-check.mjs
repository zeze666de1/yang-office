import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, matchesGlob, normalize, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'
import { resolveBuildSourceCommit } from '../build-identity/build-source-commit.mjs'
import { checkRendererNotices } from './renderer-notices.mjs'

const require = createRequire(import.meta.url)
const { assetFolders } = require('./asset-notices.cjs')
const rendererAsset = (name) => /\.(?:png|woff2)$/i.test(name)
const { digest, root, regular, publishNew, writeJSON } = require('./profile-files.cjs')
const config = require('../../electron-builder.config.cjs')
const project = resolve(import.meta.dirname, '../../..')
const pkg = require('../../../package.json')
const upstream = '9e391d93703592dabfb638e4a057bd48c2c52d3e'
const version = pkg.version
const tag = `yang-office-v${version}`
const setup = `yang-office-${version}-x64-setup.exe`
const git = (...args) =>
  execFileSync('git', args, {
    cwd: project,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  }).trimEnd()
const paths = (...args) =>
  git(...args)
    .split('\0')
    .filter(Boolean)

function sourceCheck() {
  assert(
    pkg.name === 'yang-office' &&
      pkg.productName === 'Yang Office' &&
      pkg.private === true &&
      /^\d+\.\d+\.\d+(?:-rc\.[1-9]\d*)?$/.test(version)
  )
  assert.equal(config.appId, 'com.yanggroup.office')
  assert.deepEqual(
    config.protocols.flatMap((p) => p.schemes),
    ['yang-office']
  )
  assert.equal(config.publish, null)
  assert(pkg.scripts['package:win'].endsWith('--publish never'))
  assert.equal(
    config.nsis.artifactName.replace('${version}', version).replace('${ext}', 'exe'),
    setup
  )
  assert(
    !config.nsis.deleteAppDataOnUninstall && !config.nsis.runAfterFinish && !config.nsis.perMachine
  )
  for (const item of config.win.extraResources.filter(
    (item) => item.to === 'licenses/yang-office' || item.to?.startsWith('licenses/yang-office/')
  )) {
    assert(existsSync(join(project, item.from)), item.from)
  }
  const identity = {
    upstream,
    commit: resolveBuildSourceCommit(project),
    version,
    tag,
    rendererNotices: checkRendererNotices()
  }
  // A release ZIP and a shallow checkout still have enough information to
  // compare the built app with the source. Neither can audit the fork history.
  const checkout = existsSync(join(project, '.git'))
  if (!checkout || git('rev-parse', '--is-shallow-repository') === 'true') {
    return {
      ...identity,
      input: checkout ? 'shallow' : 'archive',
      sourceChecks: false,
      clean: null
    }
  }
  // Only the Yang Office tag needs publishing. The pinned upstream commit
  // remains in the ancestry even when no upstream tags have been fetched.
  assert(!existsSync(join(project, '.yang-source-commit')), 'Unexpected archive marker in checkout')
  git('merge-base', '--is-ancestor', upstream, 'HEAD')
  assert.equal(git('hash-object', 'LICENSE'), git('rev-parse', `${upstream}:LICENSE`))
  const changes = new Set([
    ...paths('diff', '--name-only', '--no-renames', '--diff-filter=ACMRTUXB', '-z', upstream, '--'),
    ...paths('ls-files', '--others', '--exclude-standard', '-z')
  ])
  const local = [
    homedir(),
    project,
    dirname(project),
    tmpdir(),
    process.env.APPDATA,
    process.env.LOCALAPPDATA
  ]
    .filter(Boolean)
    .map((p) => p.replaceAll('\\', '/').toLowerCase())
  const issues = []
  for (const file of changes) {
    const path = join(project, file)
    const entry = lstatSync(path)
    if (
      !entry.isFile() ||
      entry.isSymbolicLink() ||
      entry.size > 100 * 1024 * 1024 ||
      /(?:^|\/)(?:\.env(?:\.|$)|\.npmrc$|\.yang-source-commit|yang-office-import|private-map\.json|history\.json|backup\.json)|(?:\.private\.json|\.(?:db(?:-wal|-shm)?|sqlite3?|log|pem|pfx|key|exe|zip|7z|bak))$/i.test(
        file
      )
    ) {
      issues.push({ file, reason: 'non-source or private file' })
      continue
    }
    const content = readFileSync(path)
    if (content.includes(0)) {
      continue
    }
    const text = content.toString('utf8')
    const normalized = text.replaceAll('\\', '/').replaceAll('//', '/').toLowerCase()
    if (local.some((p) => p.length > 4 && normalized.includes(p))) {
      issues.push({ file, reason: 'local path' })
    }
    if (
      /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-proj-)[A-Za-z0-9_-]{25,}/.test(
        text
      )
    ) {
      issues.push({ file, reason: 'possible credential' })
    }
  }
  if (issues.length) {
    console.error(JSON.stringify(issues, null, 2))
  }
  assert.equal(issues.length, 0, 'Check flagged source files before packaging')
  return {
    ...identity,
    deltaFiles: changes.size,
    clean: git('status', '--porcelain=v1', '--untracked-files=all') === '',
    sourceChecks: true
  }
}

// Run the very same comparison against development output before spending time on NSIS.
function rendererInputs(assets) {
  const hashes = new Set(
    readdirSync(assets)
      .filter(rendererAsset)
      .map((n) => digest(join(assets, n)))
  )
  const missing = []
  let checked = 0
  for (const dir of assetFolders) {
    const art = join(project, 'resources/yang', dir)
    if (!existsSync(art)) {
      continue
    }
    const names = readdirSync(art, { recursive: true, encoding: 'utf8' })
    for (const name of names.filter(rendererAsset)) {
      // motor/NOTICE.txt identifies the old helmet as a source-only comparison.
      if (dir === 'motor' && name === 'helmet.png') {
        continue
      }
      checked++
      if (!hashes.has(digest(join(art, name)))) {
        missing.push(`${dir}/${name}`)
      }
    }
  }
  return { checked, missing }
}

export function verifyPackage(folder, commit) {
  const asar = require('@electron/asar')
  const resources = join(folder, 'resources')
  const archive = regular(join(resources, 'app.asar'))
  for (const file of [
    'Yang Office.exe',
    'resources/cli/yang-office.exe',
    'resources/bin/orca.exe'
  ]) {
    regular(join(folder, file))
  }
  assert(!existsSync(join(resources, 'app-update.yml')) && !existsSync(join(folder, 'Orca.exe')))
  const metadata = JSON.parse(asar.extractFile(archive, 'package.json'))
  assert(
    metadata.name === pkg.name &&
      metadata.version === version &&
      metadata.orcaSigningProvider === 'unsigned'
  )
  const contents = asar.listPackage(archive).map((p) => p.replaceAll('\\', '/').replace(/^\//, ''))
  assert(
    !contents.some(
      (s) =>
        s.startsWith('resources/yang/') &&
        assetFolders.includes(s.split('/')[2]) &&
        rendererAsset(s)
    ),
    'Duplicate renderer assets'
  )
  assert(
    !contents.some((s) =>
      /(?:^|\/)(?:yang-office-import|\.env|\.git|private-map\.json)(?:\/|$)|\.(?:private|yang)\.json$/i.test(
        s
      )
    ),
    'Unexpected private files'
  )
  const { missing } = rendererInputs(join(resources, 'app.asar.unpacked/out/renderer/assets'))
  assert.equal(missing.length, 0, `Missing renderer input ${missing.join(', ')}`)
  assert(
    !readdirSync(join(resources, 'licenses/yang-office'), { recursive: true }).some(rendererAsset),
    'Duplicate artwork in notices'
  )
  for (const item of config.win.extraResources.filter(
    (item) => item.to === 'licenses/yang-office' || item.to?.startsWith('licenses/yang-office/')
  )) {
    const from = join(project, item.from)
    const dest = join(resources, item.to)
    const names = lstatSync(from).isDirectory()
      ? readdirSync(from, { recursive: true }).filter((n) =>
          item.filter.some((pattern) => matchesGlob(n, pattern))
        )
      : ['']
    for (const name of names) {
      assert.equal(digest(join(dest, name)), digest(join(from, name)), item.to)
    }
  }
  assert(
    contents
      .filter((s) => s.startsWith('out/main/') && s.endsWith('.js'))
      .some((s) => asar.extractFile(archive, normalize(s)).includes(commit)),
    'Missing source commit in desktop'
  )
  return digest(archive)
}

async function stageRelease(source, options) {
  assert(
    source.clean && source.commit !== upstream,
    'Stage a release from a clean Git checkout with the original Orca history and the Yang Office tag'
  )
  assert.equal(options.tag, tag)
  assert.equal(git('rev-parse', `refs/tags/${tag}^{commit}`), source.commit)
  const installer = regular(resolve(options.installer))
  assert.equal(basename(installer), setup)
  const seven = regular(resolve(options['seven-zip']))
  const target = root(options.target, true)
  return publishNew(target, [installer, seven], (stage) => {
    const archive = `${tag}-source.zip`
    const copy = join(stage, setup)
    copyFileSync(installer, copy)
    assert.equal(digest(installer), digest(copy))
    const asar = verifyInstaller(seven, copy, source.commit)
    git(
      'archive',
      '--format=zip',
      `--prefix=${tag}/`,
      `--add-virtual-file=${tag}/.yang-source-commit:${source.commit}`,
      `--output=${join(stage, archive)}`,
      source.commit
    )
    const marker = execFileSync(
      seven,
      ['e', '-so', join(stage, archive), `${tag}/.yang-source-commit`],
      { encoding: 'utf8' }
    )
    assert.equal(marker, source.commit)
    writeJSON(join(stage, 'release.json'), {
      ...source,
      asar,
      architecture: 'x64',
      signed: false,
      automaticUpdates: false
    })
    const sums = `${[archive, setup, 'release.json']
      .map((file) => `${digest(join(stage, file))}  ${file}`)
      .join('\n')}\n`
    writeFileSync(join(stage, 'SHA256SUMS'), sums, { flag: 'wx' })
    return { ...source, asar, staged: true, published: false }
  })
}

function verifyInstaller(seven, installer, commit) {
  const { mkdtempSync, rmSync } = require('node:fs')
  const scratch = mkdtempSync(join(require('node:os').tmpdir(), 'yang-package-'))
  try {
    const unpack = (source, ...rest) =>
      execFileSync(seven, ['x', '-y', '-bso0', '-bsp0', `-o${scratch}`, source, ...rest])
    unpack(installer, '-r', 'app-64.7z')
    const archives = readdirSync(scratch, { recursive: true }).filter(
      (s) => basename(s) === 'app-64.7z'
    )
    assert.equal(archives.length, 1)
    unpack(join(scratch, archives[0]))
    return verifyPackage(scratch, commit)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      tag: { type: 'string' },
      installer: { type: 'string' },
      target: { type: 'string' },
      'seven-zip': { type: 'string' },
      'renderer-assets': { type: 'string' },
      unpacked: { type: 'string' }
    }
  })
  const source = sourceCheck()
  if (values['renderer-assets']) {
    assert.equal(Object.keys(values).length, 1)
    const inputs = rendererInputs(resolve(values['renderer-assets']))
    console.log(JSON.stringify({ ...source, ...inputs }))
    if (inputs.missing.length) {
      process.exitCode = 1
    }
  } else if (values.unpacked) {
    assert.equal(Object.keys(values).length, 1)
    console.log(
      JSON.stringify({ ...source, asar: verifyPackage(resolve(values.unpacked), source.commit) })
    )
  } else if (Object.keys(values).length) {
    assert.equal(
      Object.keys(values).length,
      4,
      'Expected --installer, --seven-zip, --tag and --target'
    )
    console.log(JSON.stringify(await stageRelease(source, values)))
  } else {
    console.log(JSON.stringify(source))
  }
}
