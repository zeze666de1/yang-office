import { join } from 'node:path'
import { withTimeoutResult } from '../../shared/concurrency/promise-timeout-fallback'
import type {
  Delivery,
  DeliveryReceipt,
  DeliveryReuse,
  DeliveryRequest,
  DeliverySource
} from '../../shared/yang-deliveries'
import { WorkerThreadRequestQueue } from '../worker-threads/worker-thread-request-queue'
import { spawnWorkerThread } from '../worker-threads/worker-thread-spawn'

type Latest = Pick<Delivery, 'id' | 'filename' | 'bytes' | 'sha256'>
type Command =
  | Extract<DeliveryRequest, { action: 'list' | 'adopt' | 'useNote' }>
  | (Extract<DeliveryRequest, { action: 'reuse' }> & { receipt: string })
  | { action: 'find'; id: string }
  | { action: 'mention'; id: string; source: DeliverySource; sha256: string }
  | { action: 'probe'; source: DeliverySource }
  | { action: 'record'; row: Delivery; previous?: string; same: boolean }

type Results = {
  list: {
    deliveries: Delivery[]
    relays: (Omit<DeliveryReceipt, 'original'> & { edition: string; original: string | null })[]
    uses: (DeliveryReuse & { targetId: string })[]
  }
  find: Delivery | null
  mention: boolean
  probe: { collected: boolean; latest?: Latest }
  record: 'retained' | 'discard' | 'retry'
  adopt: boolean
  useNote: boolean
  reuse: boolean
}

// Like the journal checkpoint worker, this static source travels with the host bundle.
// Only data crosses the port. A request owns its connection, including rollback on close.
const source = `
const { parentPort } = require('node:worker_threads')
const { DatabaseSync } = require('node:sqlite')

function prepare(db) {
  db.exec("CREATE TABLE IF NOT EXISTS delivery (\
      id TEXT PRIMARY KEY, room TEXT NOT NULL, operation TEXT NOT NULL, person TEXT NOT NULL,\
      author TEXT NOT NULL, original TEXT NOT NULL, filename TEXT NOT NULL, bytes INTEGER NOT NULL,\
      recorded INTEGER NOT NULL, adopted INTEGER, useNote TEXT, UNIQUE(room,operation,original))")
  if (!db.prepare("SELECT 1 FROM pragma_table_info('delivery') WHERE name='useNote'").get()) {
    db.exec('ALTER TABLE delivery ADD COLUMN useNote TEXT')
  }
  if (!db.prepare("SELECT 1 FROM pragma_table_info('delivery') WHERE name='sha256'").get()) {
    db.exec('ALTER TABLE delivery ADD COLUMN sha256 TEXT')
  }
  db.exec("CREATE TABLE IF NOT EXISTS delivery_relay (\
    edition TEXT NOT NULL REFERENCES delivery(id), room TEXT NOT NULL, original TEXT NOT NULL,\
    operation TEXT NOT NULL, person TEXT NOT NULL, author TEXT NOT NULL,\
    PRIMARY KEY (room,operation,original))")
  db.exec("CREATE TABLE IF NOT EXISTS delivery_reuse (\
    id TEXT PRIMARY KEY, sourceId TEXT NOT NULL REFERENCES delivery(id),\
    targetId TEXT NOT NULL REFERENCES delivery(id), sourceAdopted INTEGER NOT NULL,\
    targetAdopted INTEGER NOT NULL, change TEXT NOT NULL, recorded INTEGER NOT NULL,\
    revoked INTEGER, CHECK (sourceId <> targetId));\
    CREATE UNIQUE INDEX IF NOT EXISTS current_reuse ON delivery_reuse(sourceId,targetId) WHERE revoked IS NULL")
}

function probe(db, row) {
  const args = [row.room, row.operation, row.original]
  const found = db.prepare("SELECT id FROM delivery WHERE room=? AND operation=? AND original=?\
    UNION ALL SELECT edition FROM delivery_relay WHERE room=? AND operation=? AND original=? LIMIT 1")
    .get(...args, ...args)
  if (found || row.original.startsWith('data:')) return { collected: !!found }
  const latest = db.prepare("SELECT id,filename,bytes,sha256 FROM delivery\
    WHERE room=? AND original=? ORDER BY recorded DESC,rowid DESC LIMIT 1").get(row.room, row.original)
  return { collected: false, latest }
}

function execute(db, command) {
  switch (command.action) {
    case 'probe':
      return probe(db, command.source)
    case 'record': {
      const row = command.row
      const { collected, latest } = probe(db, row)
      if (collected) return 'discard'
      if (latest?.id !== command.previous) return 'retry'
      if (command.same && latest) {
        db.prepare("INSERT INTO delivery_relay (edition,room,original,operation,person,author)\
          VALUES (?,?,?,?,?,?)").run(latest.id, row.room, row.original, row.operation, row.person, row.author)
        return 'discard'
      }
      db.prepare("INSERT INTO delivery (id,room,operation,person,author,original,filename,bytes,recorded,sha256)\
        VALUES (?,?,?,?,?,?,?,?,?,?)").run(row.id, row.room, row.operation, row.person, row.author,
          row.original, row.filename, row.bytes, Date.now(), row.sha256)
      return 'retained'
    }
    case 'mention': {
      const { id, source: row, sha256 } = command
      if (!db.prepare('SELECT 1 FROM delivery WHERE id=? AND room=? AND sha256=?')
        .get(id, row.room, sha256)) return false
      if (!probe(db, row).collected) {
        db.prepare("INSERT INTO delivery_relay (edition,room,original,operation,person,author)\
          SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM delivery_relay\
          WHERE edition=? AND operation=? AND person=?)")
          .run(id, row.room, row.original, row.operation, row.person, row.author,
            id, row.operation, row.person)
      }
      return true
    }
    case 'adopt':
      if (!command.value) {
        db.prepare('UPDATE delivery_reuse SET revoked=? WHERE revoked IS NULL AND (sourceId=? OR targetId=?)')
          .run(Date.now(), command.id, command.id)
      }
      return (command.value
        ? db.prepare('UPDATE delivery SET adopted=COALESCE(adopted, ?) WHERE id=?').run(Date.now(), command.id)
        : db.prepare('UPDATE delivery SET adopted=NULL,useNote=NULL WHERE id=?').run(command.id)).changes === 1
    case 'useNote':
      return db.prepare('UPDATE delivery SET useNote=? WHERE id=? AND adopted=? AND useNote IS ?')
        .run(command.value || null, command.id, command.adopted, command.previous).changes === 1
    case 'reuse': {
      const { id, sourceId, sourceAdopted, targetAdopted, previous, change, receipt } = command
      // Edition content is immutable. Recheck both adoption epochs and the edited link under the lock.
      const current = db.prepare('SELECT 1 FROM delivery WHERE id=? AND adopted=?')
      if (!current.get(sourceId, sourceAdopted) || !current.get(id, targetAdopted)) return false
      const active = db.prepare('SELECT id FROM delivery_reuse WHERE sourceId=? AND targetId=? AND revoked IS NULL')
        .get(sourceId, id)
      if ((active?.id ?? null) !== previous || (!active && change === null)) return false
      const now = Date.now()
      if (active) db.prepare('UPDATE delivery_reuse SET revoked=? WHERE id=?').run(now, active.id)
      if (change !== null) {
        db.prepare('INSERT INTO delivery_reuse (id,sourceId,targetId,sourceAdopted,targetAdopted,change,recorded)\
          VALUES (?,?,?,?,?,?,?)').run(receipt, sourceId, id, sourceAdopted, targetAdopted, change, now)
      }
      return true
    }
    case 'find':
      return db.prepare("SELECT id,room,operation,person,author,'' AS original,filename,bytes,recorded,adopted,useNote,sha256\
        FROM delivery WHERE id=?").get(command.id) ?? null
    case 'list':
      return {
        deliveries: db.prepare("SELECT id,room,operation,person,author,\
          CASE WHEN original LIKE 'data:%' THEN '' ELSE original END AS original,filename,bytes,recorded,adopted,useNote,sha256\
          FROM delivery ORDER BY recorded DESC, rowid DESC").all(),
        relays: db.prepare("SELECT r.edition,r.person,r.author,r.operation,\
          NULLIF(r.original,d.original) AS original FROM delivery_relay r\
          JOIN delivery d ON d.id=r.edition ORDER BY r.rowid").all(),
        uses: db.prepare('SELECT * FROM delivery_reuse ORDER BY rowid DESC').all()
      }
    default:
      throw new Error('Unknown delivery operation')
  }
}

function withDatabase(filename, command) {
  const db = new DatabaseSync(filename)
  try {
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE')
    prepare(db)
    const value = execute(db, command)
    db.exec('COMMIT')
    return value
  } finally {
    db.close()
  }
}

parentPort.on('message', ({ id, filename, command }) => {
  try {
    parentPort.postMessage({ id, result: { [command.action]: withDatabase(filename, command) } })
  } catch (error) {
    parentPort.postMessage({ id, error })
  }
})
`

const queue = new WorkerThreadRequestQueue<
  { id: number; filename: string; command: Command },
  { id: number; result?: Partial<Results>; error?: Error }
>({
  factory: () => spawnWorkerThread(source, { name: 'orca-profile-state-writer', eval: true }),
  idleTeardownMs: 10_000,
  awaitRetirement: true,
  maxConsecutiveDeaths: 2,
  createUnavailableError: (message) => new Error(message),
  describeTimeout: () => '交付柜响应超时，请稍后重试。',
  describeExit: (code) => `交付柜线程已退出（${code}）。`,
  describeCrashLoop: (error) => `交付柜暂不可用（${error}）。`,
  onUnavailable: (error) => console.warn('[office-deliveries] worker unavailable', error)
})

export async function deliveryQuery<C extends Command>(
  root: string,
  command: C
): Promise<Results[C['action']]> {
  const filename = join(root, 'versions.sqlite')
  // An idle worker can still be exiting when the next cabinet opens. Wait before dispatch
  // so the request is enqueued only once, even for writes with an unknown commit outcome.
  if (queue.isRetiring && !(await withTimeoutResult(queue.retired(), 10_000)).ok) {
    throw new Error('上一次交付柜操作尚未退出，本次请求未发送，请稍后刷新。')
  }
  const reply = await queue.dispatch((id) => ({ id, filename, command }), 30_000)
  if (reply.error) {
    throw reply.error
  }
  const action: C['action'] = command.action
  const value = reply.result?.[action]
  if (value === undefined) {
    throw new Error('未收到交付柜结果。')
  }
  return value
}
