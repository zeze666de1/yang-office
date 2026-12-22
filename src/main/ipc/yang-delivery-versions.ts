import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { realpath } from 'node:fs/promises'
import { z } from 'zod'
import type { Delivery, DeliveryReceipt, DeliverySource } from '../../shared/yang-deliveries'
import { fileSha256 } from '../node-runtime/pinned-runtime-materializer'

export function prepareVersions(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS delivery (
      id TEXT PRIMARY KEY, room TEXT NOT NULL, operation TEXT NOT NULL, person TEXT NOT NULL,
      author TEXT NOT NULL, original TEXT NOT NULL, filename TEXT NOT NULL, bytes INTEGER NOT NULL,
      recorded INTEGER NOT NULL, adopted INTEGER, useNote TEXT, UNIQUE(room,operation,original)
    )`)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('delivery') WHERE name='useNote'").get()) {
    db.exec('ALTER TABLE delivery ADD COLUMN useNote TEXT')
  }
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_relay (
    edition TEXT NOT NULL REFERENCES delivery(id), room TEXT NOT NULL, original TEXT NOT NULL,
    operation TEXT NOT NULL, person TEXT NOT NULL, author TEXT NOT NULL,
    PRIMARY KEY (room,operation,original)
  )`)
}

export function alreadyCollected(db: DatabaseSync, source: DeliverySource) {
  const args = [source.room, source.operation, source.original]
  return !!db
    .prepare(`SELECT id FROM delivery WHERE room=? AND operation=? AND original=?
    UNION ALL SELECT edition FROM delivery_relay WHERE room=? AND operation=? AND original=? LIMIT 1`)
    .get(...args, ...args)
}

// A manager forwarding a colleague's link should keep the receipt, not earn a second adoption.
// Compare the latest saved bytes, never just a matching file name or size.
async function sameVersion(
  db: DatabaseSync,
  root: string,
  row: Delivery
): Promise<string | undefined> {
  if (row.original.startsWith('data:')) {
    return
  }
  const last = db
    .prepare(`SELECT id,filename,bytes FROM delivery
    WHERE room=? AND original=? ORDER BY recorded DESC,rowid DESC LIMIT 1`)
    .get(row.room, row.original) as Pick<Delivery, 'id' | 'filename' | 'bytes'> | undefined
  if (
    !last ||
    row.filename !== last.filename ||
    last.bytes !== row.bytes ||
    !z.uuid().safeParse(last.id).success
  ) {
    return
  }
  const prior = join(root, last.id, last.filename)
  if (
    (await realpath(prior).catch(() => null)) !== join(await realpath(root), last.id, last.filename)
  ) {
    return
  }
  const [previous, incoming] = await Promise.all([
    fileSha256(prior),
    fileSha256(join(root, row.id, row.filename))
  ])
  return previous && previous === incoming ? last.id : undefined
}

/** Returns true only if the new directory is the retained copy. */
export async function recordVersion(
  db: DatabaseSync,
  root: string,
  row: Delivery
): Promise<boolean> {
  const same = await sameVersion(db, root, row)
  if (alreadyCollected(db, row)) {
    return false
  }
  if (same) {
    db.prepare(`INSERT OR IGNORE INTO delivery_relay (edition,room,original,operation,person,author)
      VALUES (?,?,?,?,?,?)`).run(
      same,
      row.room,
      row.original,
      row.operation,
      row.person,
      row.author
    )
    return false
  }
  return (
    db
      .prepare(`INSERT OR IGNORE INTO delivery (id,room,operation,person,author,original,filename,bytes,recorded)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(
        row.id,
        row.room,
        row.operation,
        row.person,
        row.author,
        row.original,
        row.filename,
        row.bytes,
        row.recorded
      ).changes === 1
  )
}

export function listVersions(db: DatabaseSync) {
  const deliveries: Delivery[] = db
    .prepare(
      "SELECT id,room,operation,person,author,CASE WHEN original LIKE 'data:%' THEN '' ELSE original END AS original,filename,bytes,recorded,adopted,useNote FROM delivery ORDER BY recorded DESC, rowid DESC"
    )
    .all() as Omit<Delivery, 'relays'>[]
  const byId = new Map(deliveries.map((row) => [row.id, row]))
  const relays = db
    .prepare('SELECT edition,person,author,operation FROM delivery_relay ORDER BY rowid')
    .all() as (DeliveryReceipt & { edition: string })[]
  for (const { edition, ...ref } of relays) {
    const row = byId.get(edition)
    if (row) {
      row.relays ??= []
      row.relays.push(ref)
    }
  }
  return deliveries
}
