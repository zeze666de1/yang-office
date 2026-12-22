'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {
  directory,
  root,
  historyBoundary,
  localAbsolute,
  protectedReference,
  botControlFile,
  overlaps,
  offlineDatabase,
  publishNew,
  writeJSON,
  digest
} = require('./profile-files.cjs')
const {
  readOrcaJournalVisibleMessages,
  buildRowDecoder,
  VISIBLE_MESSAGE_WHERE
} = require('../../../src/main/ai-vault/scanners/orca-journal/session-scanner-orca-journal-sqlite-read.ts')
const { redactBotText } = require('../../../src/shared/bots/bot-text-scan.ts')
const { botGroupTurnReplyText } = require('../../../src/shared/bots/bot-group.ts')
const { toWindowsHostDrivePath } = require('../../../src/shared/file-links/file-uri-path.ts')
const { deliveryLinks } = require('../../../src/shared/yang-delivery-links.ts')

const plainText = (value) => redactBotText(value ?? '').text

// Keep the exact deliveryLinks path for matching a reply. Only a verified ordinary
// file gets a host path, never a network path, device, stream or redirected file.
function fileEvidence(file, approved, excluded = []) {
  const roots = Array.isArray(approved) ? approved : approved ? [approved] : []
  if (!roots.length) {
    return { file, status: 'unchecked' }
  }
  const hostPath = toWindowsHostDrivePath(file, roots[0], '')
  const base = localAbsolute(hostPath) && roots.find((dir) => overlaps(dir, hostPath))
  if (!base) {
    return { file, status: 'outside' }
  }
  if (
    protectedReference(hostPath) ||
    excluded.some((dir) => overlaps(dir, hostPath)) ||
    // Match the history reader's exclusions even for bot homes outside the profile.
    botControlFile(path.basename(path.resolve(hostPath)))
  ) {
    return { file, status: 'blocked' }
  }
  const parts = path.relative(base, hostPath).split(path.sep)
  if (
    parts.some(
      (s) => !s || /[.: ]$|[:*?"<>|]|^(?:con|aux|nul|prn|(?:com|lpt)[0-9])(?:\.|$)/i.test(s)
    )
  ) {
    return { file, status: 'outside' }
  }
  try {
    let parent = base
    for (const folder of parts.slice(0, -1)) {
      parent = directory(path.join(parent, folder))
    }
    const candidate = path.join(parent, parts.at(-1))
    const stat = fs.lstatSync(candidate)
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      return { file, status: 'blocked' }
    }
    const resolvedPath = fs.realpathSync.native(candidate)
    if (path.relative(candidate, resolvedPath) !== '') {
      return { file, status: 'blocked' }
    }
    return {
      file,
      status: 'readable',
      resolvedPath,
      bytes: stat.size,
      sha256: digest(resolvedPath)
    }
  } catch (e) {
    return { file, status: e.code === 'ENOENT' ? 'missing' : 'blocked' }
  }
}

function visibleText(db, id) {
  const visible = readOrcaJournalVisibleMessages(db, { orcaSessionId: id })
  if (!visible) {
    return []
  }
  const { header, floorClause, floorParams } = visible
  const tails = db
    .prepare("SELECT 1 FROM sqlite_master WHERE name='journal_text_tail' AND type='table'")
    .get()
  const decode = buildRowDecoder(db, Boolean(tails), id, header.epoch)
  const rows = db.prepare(
    `SELECT item_id,payload_json FROM journal_items WHERE ${VISIBLE_MESSAGE_WHERE}${
      floorClause
    } ORDER BY sequence, sequence_index, ordinal`
  )
  const result = []
  for (const row of rows.iterate(id, header.epoch, ...floorParams)) {
    const message = decode(row)
    if (!message) {
      continue
    }
    const text = message.blocks
      .filter((b) => b.kind === 'text')
      .map((b) => plainText(b.text))
      .join('\n')
    if (text) {
      result.push({ role: message.role, timestamp: message.timestamp, text })
    }
  }
  return result
}

function history(source, options, profile, room, readOnly) {
  const target = root(options.target, true)
  const roots =
    options.files === undefined ? [] : options.files.split(path.delimiter).map(historyBoundary)
  const journal = path.join(source, 'agent-session-domain.db')
  const sessions = profile.bots.filter((bot) => bot.chatSessionId)
  const chats = fs.existsSync(journal)
    ? offlineDatabase(journal, (copy) =>
        readOnly(copy, (db) =>
          sessions.map((bot) => ({
            botId: bot.id,
            messages: visibleText(db, bot.chatSessionId)
          }))
        )
      ).filter((chat) => chat.messages.length)
    : []
  const links = new Set()
  const messages = room.messages.map((m) => ({
    id: m.id,
    groupId: m.groupId,
    threadId: m.threadId,
    sequence: m.sequence,
    createdAt: m.createdAt,
    text: plainText(m.text),
    replies: m.turns
      .filter((t) => !t.revoked)
      .map((t) => {
        for (const link of deliveryLinks(t)) {
          links.add(link.path)
        }
        return {
          botId: t.botId,
          operationId: t.operationId,
          text: plainText(botGroupTurnReplyText(t.reply, t.answer))
        }
      })
  }))
  // Reuse the room's link parser on visible assistant replies. Never consult hidden
  // text, tool payloads or a user's quoted input for delivery file access.
  for (const chat of chats) {
    for (const message of chat.messages) {
      if (message.role === 'assistant') {
        for (const link of deliveryLinks({ reply: message.text })) {
          links.add(link.path)
        }
      }
    }
  }
  const files = Array.from(links, (file) => fileEvidence(file, roots, [source, target]))
  const summary = {
    messages: messages.length,
    links: files.length,
    readable: files.filter((f) => f.status === 'readable').length,
    journalAvailable: fs.existsSync(journal),
    referencedChats: sessions.length,
    visibleChats: chats.length,
    visiblePrivateMessages: chats.reduce((n, c) => n + c.messages.length, 0)
  }
  return publishNew(target, [source], (stage) => {
    writeJSON(path.join(stage, 'history.json'), {
      format: 'yang-office-history-v1',
      summary,
      messages,
      chats,
      files
    })
    return summary
  })
}
module.exports = { history, fileEvidence, visibleText }
