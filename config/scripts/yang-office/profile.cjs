'use strict'
const { parseArgs } = require('node:util')
const { check, root, saveOrRestore } = require('./profile-files.cjs')

async function main(argv) {
  const [action, ...args] = argv
  const usage = {
    inspect: ['source', 'homes', 'memory'],
    history: ['source', 'target', 'files'],
    migrate: ['source', 'homes', 'target', 'directory', 'projects', 'memory', 'history', 'files'],
    verify: ['target'],
    backup: ['source', 'target'],
    restore: ['source', 'target']
  }
  if (action === '--help') {
    return usage
  }
  check(Object.hasOwn(usage, action), 'use inspect, history, migrate, verify, backup or restore')
  const options = Object.fromEntries(
    usage[action].map((key) => [
      key,
      { type: key === 'memory' || key === 'history' ? 'boolean' : 'string' }
    ])
  )
  const { values, tokens } = parseArgs({ args, options, tokens: true })
  check(new Set(tokens.map((t) => t.name)).size === tokens.length, 'repeated option')
  if (action === 'migrate' && values.files !== undefined) {
    check(values.history, 'migrate --files requires --history')
  }
  if (action === 'backup' || action === 'restore') {
    return saveOrRestore(root(values.source), root(values.target, true), action === 'restore')
  }
  return require('./native-profile.cjs').run(action, values)
}

module.exports = { main }
if (require.main === module) {
  main(process.argv.slice(2))
    .then((report) => console.log(JSON.stringify(report, null, 2)))
    .catch((error) => {
      console.error('Yang Office:', error.reason ?? error.code ?? error.name)
      process.exitCode = 1
    })
}
