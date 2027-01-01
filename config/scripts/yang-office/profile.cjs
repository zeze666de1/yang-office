'use strict'
const { parseArgs } = require('node:util')
const { check, root, saveOrRestore } = require('./profile-files.cjs')

async function main(argv) {
  const [action, ...args] = argv
  const usage = {
    inspect: ['source', 'homes', 'memory', 'editions'],
    history: ['source', 'target', 'files'],
    migrate: [
      'source',
      'homes',
      'target',
      'directory',
      'projects',
      'memory',
      'history',
      'files',
      'edition',
      'work-root'
    ],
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
      { type: ['memory', 'history', 'editions'].includes(key) ? 'boolean' : 'string' }
    ])
  )
  const { values, tokens } = parseArgs({ args, options, tokens: true })
  check(new Set(tokens.map((t) => t.name)).size === tokens.length, 'repeated option')
  if (action === 'migrate' && values.files !== undefined) {
    check(values.history, 'migrate --files requires --history')
  }
  if (values.edition !== undefined || values['work-root'] !== undefined) {
    check(values.edition && values['work-root'], 'use --edition with --work-root')
  }
  if (action === 'backup' || action === 'restore') {
    return saveOrRestore(root(values.source), root(values.target, true), action === 'restore')
  }
  return require('./native-profile.cjs').run(action, values)
}

module.exports = { main }
if (require.main === module) {
  main(process.argv.slice(2))
    .then((report) => {
      // Keep redirected reports and callers of main() byte-compatible.
      if (process.stderr.isTTY && report.editions) {
        process.stderr.write(
          '请核对原群、工号和操作号。用 --edition 选择一份留版，--work-root 指向对应项目的离线目录。\n'
        )
      } else if (process.stderr.isTTY && report.edition) {
        process.stderr.write(
          '仅核对所选留版、同稿转交、工作稿及其相对配图。原帖路径保持不变。其他交件和跨版复用未迁入。\n'
        )
      } else if (process.stderr.isTTY && 'deliveryLinks' in report) {
        process.stderr.write(
          'deliveryLinks 只统计群回复中去重后的文件路径。迁入不复制交件原件，也不迁入成品柜的留版、转交、采用或复用记录。verify 不核对原件和这些柜内记录。\n'
        )
      }
      console.log(JSON.stringify(report, null, 2))
    })
    .catch((error) => {
      console.error('Yang Office:', error.reason ?? error.code ?? error.name)
      process.exitCode = 1
    })
}
