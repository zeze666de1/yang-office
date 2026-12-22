import { join } from 'node:path'
import type {
  Delivery,
  DeliveryReceipt,
  DeliveryRequest,
  DeliverySource
} from '../../shared/yang-deliveries'
import { WorkerThreadRequestQueue } from '../worker-threads/worker-thread-request-queue'
import { spawnWorkerThread } from '../worker-threads/worker-thread-spawn'

type Latest = Pick<Delivery, 'id' | 'filename' | 'bytes'>
type Command =
  | Extract<DeliveryRequest, { action: 'list' | 'adopt' | 'useNote' }>
  | { action: 'find'; id: string }
  | { action: 'probe'; source: DeliverySource }
  | { action: 'record'; row: Delivery; previous?: string; same: boolean }

type Results = {
  list: { deliveries: Delivery[]; relays: (DeliveryReceipt & { edition: string })[] }
  find: Delivery | null
  probe: { collected: boolean; latest?: Latest }
  record: 'retained' | 'discard' | 'retry'
  adopt: boolean
  useNote: boolean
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
  db.exec("CREATE TABLE IF NOT EXISTS delivery_relay (\
    edition TEXT NOT NULL REFERENCES delivery(id), room TEXT NOT NULL, original TEXT NOT NULL,\
    operation TEXT NOT NULL, person TEXT NOT NULL, author TEXT NOT NULL,\
    PRIMARY KEY (room,operation,original))")
}

function probe(db, row) {
  const args = [row.room, row.operation, row.original]
  const found = db.prepare("SELECT id FROM delivery WHERE room=? AND operation=? AND original=?\
    UNION ALL SELECT edition FROM delivery_relay WHERE room=? AND operation=? AND original=? LIMIT 1")
    .get(...args, ...args)
  if (found || row.original.startsWith('data:')) return { collected: !!found }
  const latest = db.prepare("SELECT id,filename,bytes FROM delivery\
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
      db.prepare("INSERT INTO delivery (id,room,operation,person,author,original,filename,bytes,recorded)\
        VALUES (?,?,?,?,?,?,?,?,?)").run(row.id, row.room, row.operation, row.person, row.author,
          row.original, row.filename, row.bytes, Date.now())
      return 'retained'
    }
    case 'adopt':
      return (command.value
        ? db.prepare('UPDATE delivery SET adopted=COALESCE(adopted, ?) WHERE id=?').run(Date.now(), command.id)
        : db.prepare('UPDATE delivery SET adopted=NULL,useNote=NULL WHERE id=?').run(command.id)).changes === 1
    case 'useNote':
      return db.prepare('UPDATE delivery SET useNote=? WHERE id=? AND adopted=? AND useNote IS ?')
        .run(command.value || null, command.id, command.adopted, command.previous).changes === 1
    case 'find':
      return db.prepare("SELECT id,room,operation,person,author,'' AS original,filename,bytes,recorded,adopted,useNote\
        FROM delivery WHERE id=?").get(command.id) ?? null
    case 'list':
      return {
        deliveries: db.prepare("SELECT id,room,operation,person,author,\
          CASE WHEN original LIKE 'data:%' THEN '' ELSE original END AS original,filename,bytes,recorded,adopted,useNote\
          FROM delivery ORDER BY recorded DESC, rowid DESC").all(),
        relays: db.prepare('SELECT edition,person,author,operation FROM delivery_relay ORDER BY rowid').all()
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
