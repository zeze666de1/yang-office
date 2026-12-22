'use strict'
const fs = require('node:fs')
const { dirname, join } = require('node:path')
const { check, botControlFile, directory } = require('./profile-files.cjs')
const { redactBotText, scanBotText } = require('../../../src/shared/bots/bot-text-scan.ts')
const { BOT_MEMORY_SEED, localBotHomeFilesystem } = require('../../../src/main/bots/bot-home.ts')

// Match the native topic reader's memory/*.md, including non-English topics.
// The only subdirectory used here is bot-memory-journal's monthly Markdown log.
function topic(name) {
  return (
    name.endsWith('.md') &&
    !name.startsWith('.') &&
    !botControlFile(name) &&
    !/[\\/:*?"<>|\p{Cc}]|^(?:con|aux|nul|prn|(?:com|lpt)\d)\./iu.test(name) &&
    !/(?:^|[_. -])(?:credentials?|secrets?|tokens?|passwords?|api[-_ ]?keys?|private[-_ ]?keys?|auth|instructions?|prompts?|skills?|指令|提示词|密码|凭证|密钥)(?:[_. -]|$)/i.test(
      name
    )
  )
}

function memoryText(raw) {
  const { text } = redactBotText(raw)
  const unsafe = new Set(scanBotText(text).map((flag) => flag.line))
  return text
    .split('\n')
    .map((line, i) =>
      unsafe.has(i + 1) ||
      /(?:密码|口令|令牌|密钥|私钥|验证码|凭证)\s*(?:[:：=]|是|为)\s*\S/u.test(line)
        ? '[line left out]'
        : line
    )
    .join('\n')
}

// Only called after the offline folder's owner was matched against the bot record.
function readMemory(home) {
  const files = []
  const add = (kind, relative) => {
    const path = join(home, relative)
    const stat = fs.lstatSync(path)
    check(stat.isFile() && stat.nlink === 1, 'memory requires ordinary, unlinked files')
    const bytes = fs.readFileSync(path)
    check(!bytes.includes(0), 'expected Markdown memory')
    const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    const text = memoryText(raw)
    files.push({ kind, relative, text, filtered: text !== raw })
  }
  const exists = (path) => fs.lstatSync(join(home, path), { throwIfNoEntry: false })
  if (exists('MEMORY.md')) {
    add('indexes', 'MEMORY.md')
  }
  if (exists('memory')) {
    const folder = directory(join(home, 'memory'))
    for (const name of fs.readdirSync(folder).filter(topic).sort()) {
      add('topics', join('memory', name))
    }
    if (exists(join('memory', 'journal'))) {
      const journal = directory(join(folder, 'journal'))
      for (const name of fs.readdirSync(journal).sort()) {
        if (/^\d{4}-(?:0[1-9]|1[0-2])\.md$/.test(name)) {
          add('journals', join('memory', 'journal', name))
        }
      }
    }
  }
  return files
}

function memorySummary(homes) {
  const counts = {
    employees: 0,
    indexes: 0,
    nonSeedIndexes: 0,
    topics: 0,
    journals: 0,
    filtered: 0
  }
  for (const { memory } of homes) {
    counts.employees += Number(memory.length > 0)
    for (const { kind, text, filtered } of memory) {
      counts[kind]++
      counts.filtered += Number(filtered)
      if (kind === 'indexes') {
        const index = text.trim().replaceAll('\r\n', '\n')
        counts.nonSeedIndexes += Number(Boolean(index) && index !== BOT_MEMORY_SEED.trim())
      }
    }
  }
  return counts
}

// Pre-seed only the new staging home. writeBotHome uses exclusive creation for
// MEMORY.md, so a missing source index falls back to the native seed.
async function writeMemory(home, files) {
  for (const { relative, text } of files) {
    const path = join(home, relative)
    await localBotHomeFilesystem.makeDirectory(dirname(path))
    check(
      await localBotHomeFilesystem.writeText(path, text, { exclusive: true }),
      'duplicate memory destination'
    )
    check((await localBotHomeFilesystem.readText(path)) === text, 'memory readback mismatch')
  }
}

module.exports = { readMemory, memorySummary, writeMemory }
