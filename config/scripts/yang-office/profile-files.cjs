'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')

const check = (ok, reason) => {
  if (!ok) {
    throw Object.assign(new Error(reason), { reason })
  }
}
const readJSON = (file) => JSON.parse(fs.readFileSync(regular(file), 'utf8').replace(/^\uFEFF/, ''))
const writeJSON = (file, value) =>
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })

function plain(file, folder) {
  const entry = fs.lstatSync(file)
  check(
    !entry.isSymbolicLink() && (folder ? entry.isDirectory() : entry.isFile()),
    'expected regular file or directory, no links'
  )
  return file
}
function regular(file) {
  return plain(file, false)
}
function directory(file) {
  return plain(file, true)
}
function overlaps(a, b) {
  const rel = path.relative(a, b)
  return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`))
}
function localAbsolute(value) {
  return (
    typeof value === 'string' &&
    path.isAbsolute(value) &&
    !/^[\\/]{2}/.test(value) &&
    (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(value))
  )
}

function localDirectory(value, fresh) {
  check(localAbsolute(value), 'use an absolute local path')
  const dir = path.resolve(value)
  if (process.platform === 'win32') {
    check(!/[:*?"<>|]|[. ](?:[\\/]|$)/.test(dir.slice(2)), 'invalid Windows directory')
  }
  check(path.dirname(dir) !== dir, 'drive root refused')
  const parent = directory(path.dirname(dir))
  check(path.relative(fs.realpathSync(parent), parent) === '', 'redirected parent')
  if (!fresh) {
    directory(dir)
    check(path.relative(fs.realpathSync(dir), dir) === '', 'redirected directory')
  } else {
    check(!fs.lstatSync(dir, { throwIfNoEntry: false }), 'destination already exists')
  }
  return dir
}

function protectedPath(candidate, includeAncestors, reference) {
  const home = os.homedir()
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const forbidden = ['Orca', 'orca-dev', 'orca-dev-wt'].map((n) => path.join(appData, n))
  forbidden.push(path.join(home, '.orca'), path.resolve(__dirname, '../../..'))
  // Backups still need access to a stopped Yang Office profile.
  if (reference) {
    forbidden.push(path.join(home, '.yang-office'))
    for (const name of ['Yang Office', 'yang-office-dev', 'yang-office-dev-wt']) {
      forbidden.push(path.join(appData, name))
    }
  }
  const first = path.relative(home, candidate).split(path.sep)[0]
  return (
    /^\.orca-[a-f0-9]{8}$/i.test(first) ||
    forbidden.some((d) => overlaps(d, candidate) || (includeAncestors && overlaps(candidate, d)))
  )
}

function root(value, fresh = false) {
  const dir = localDirectory(value, fresh)
  check(
    !protectedPath(dir, true, false),
    'use an offline copy outside the repository and upstream profile'
  )
  return dir
}

function protectedReference(candidate, includeAncestors = false) {
  return protectedPath(candidate, includeAncestors, true)
}

function botControlFile(name) {
  return /^(?:(?:AGENTS|CLAUDE|SOUL|MEMORY|USER|IDENTITY|TOOLS|HEARTBEAT)\.md|bot\.json)$/i.test(
    name
  )
}

// A registered home may contain protected children. Only its directory identity is read.
// Never apply this exception to writable targets or to a different repository mapping.
function projectReference(value, original) {
  const dir = localDirectory(value, false)
  const registeredHome =
    path.relative(os.homedir(), dir) === '' &&
    localAbsolute(original) &&
    path.relative(original, dir) === ''
  check(!protectedReference(dir, !registeredHome), 'protected project path')
  return dir
}

// A file boundary grants no recursive access. Each pointer is screened separately.
function historyBoundary(value) {
  const dir = localDirectory(value, false)
  check(!protectedReference(dir), 'protected history folder')
  return dir
}
function child(dir, name) {
  check(
    typeof name === 'string' &&
      /^[a-zA-Z0-9_-]+$/.test(name) &&
      !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name),
    'invalid directory name'
  )
  return path.join(dir, name)
}

async function publishNew(target, inputs, populate) {
  root(target, true)
  check(
    inputs.every((input) => !overlaps(input, target) && !overlaps(target, input)),
    'overlapping input and destination'
  )
  const staging = fs.mkdtempSync(path.join(path.dirname(target), '.yang-import-'))
  try {
    const report = await populate(staging)
    root(target, true)
    fs.renameSync(staging, target)
    return report
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true })
    throw error
  }
}

function digest(file) {
  const hash = createHash('sha256')
  const fd = fs.openSync(regular(file), 'r')
  const data = Buffer.allocUnsafe(1024 * 1024)
  try {
    for (let n; (n = fs.readSync(fd, data, 0, data.length, null)) > 0;) {
      hash.update(data.subarray(0, n))
    }
    return hash.digest('hex')
  } finally {
    fs.closeSync(fd)
  }
}

// SQLite may create a shared-memory file even for a read-only WAL connection.
function offlineDatabase(file, fn) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'yang-read-'))
  try {
    const copy = path.join(scratch, path.basename(file))
    check(!fs.existsSync(`${file}-journal`), 'database recovery needed')
    const parts = ['', '-wal', '.authority'].filter((s) => fs.existsSync(file + s))
    for (const part of parts) {
      fs.copyFileSync(regular(file + part), copy + part)
    }
    for (const part of parts) {
      check(digest(file + part) === digest(copy + part), 'database changed, close the source')
    }
    check(
      parts.includes('-wal') === fs.existsSync(`${file}-wal`),
      'database changed, close the source'
    )
    return fn(copy)
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

function inventory(dir) {
  const files = []
  function visit(folder) {
    for (const name of fs.readdirSync(folder).sort()) {
      const item = path.join(folder, name)
      const rel = path.relative(dir, item)
      if (fs.lstatSync(item).isDirectory()) {
        files.push([rel, null])
        visit(directory(item))
      } else {
        files.push([rel, digest(item)])
      }
    }
  }
  visit(directory(dir))
  return files
}

async function saveOrRestore(source, target, restore) {
  return publishNew(target, [source], (stage) => {
    const input = restore ? directory(path.join(source, 'profile')) : source
    const output = restore ? stage : path.join(stage, 'profile')
    const meta = restore ? readJSON(path.join(source, 'backup.json')) : null
    if (restore) {
      check(
        meta.format === 'yang-office-backup-v1' && path.relative(meta.original, target) === '',
        'restore to the original path after moving the old directory aside'
      )
    }
    check(
      !['SingletonLock', 'SingletonCookie', 'SingletonSocket'].some((n) =>
        fs.lstatSync(path.join(input, n), { throwIfNoEntry: false })
      ),
      'close the application first'
    )
    regular(path.join(input, 'orca-profile-index.json'))
    const entries = inventory(input)
    const signature = JSON.stringify(entries)
    if (restore) {
      check(signature === JSON.stringify(meta.entries), 'backup integrity mismatch')
    }
    // The staging directory already exists. Keep exclusive creation on each child.
    if (!restore) {
      fs.mkdirSync(output)
    }
    for (const name of fs.readdirSync(input)) {
      fs.cpSync(path.join(input, name), path.join(output, name), {
        recursive: true,
        force: false,
        errorOnExist: true,
        preserveTimestamps: true,
        verbatimSymlinks: true,
        filter: (file) => {
          const stat = fs.lstatSync(file)
          check(
            !stat.isSymbolicLink() && (stat.isFile() || stat.isDirectory()),
            'backup link refused'
          )
          return true
        }
      })
    }
    check(
      signature === JSON.stringify(inventory(output)) &&
        signature === JSON.stringify(inventory(input)),
      'backup changed during copy'
    )
    if (!restore) {
      writeJSON(path.join(stage, 'backup.json'), {
        format: 'yang-office-backup-v1',
        original: source,
        entries
      })
    }
    return {
      action: restore ? 'restore' : 'backup',
      files: entries.filter(([, hash]) => hash).length,
      verified: true
    }
  })
}
module.exports = {
  check,
  root,
  localAbsolute,
  protectedReference,
  botControlFile,
  historyBoundary,
  projectReference,
  child,
  regular,
  directory,
  overlaps,
  inventory,
  digest,
  offlineDatabase,
  publishNew,
  readJSON,
  writeJSON,
  saveOrRestore
}
