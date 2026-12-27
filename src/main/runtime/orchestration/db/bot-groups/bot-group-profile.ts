import { basename } from 'node:path'
import { DEFAULT_LOCAL_ORCA_PROFILE_ID } from '../../../../../shared/orca-profiles/orca-profiles'
import { LegacyBotGroupSchema } from '../../../../../shared/bots/bot-group-schema'
import type { OrchestrationDbConnection } from '../orchestration-db'

type ProfileStore = {
  getProfileStorageDirectory?: () => string
  getFolderWorkspaces?: () => readonly { id: string }[]
  getBots?: () => readonly { id: string }[]
}

type Profile = { id: string; store: ProfileStore }
const profiles = new WeakMap<OrchestrationDbConnection['db'], Profile>()
const initialized = new WeakSet<OrchestrationDbConnection['db']>()

// The runtime store belongs to the open profile, even while the next profile is being selected.
// Never read the mutable next-launch preference to decide who owns an in-flight save.
export function bindBotGroupProfile({ db }: OrchestrationDbConnection, store: ProfileStore) {
  const directory = store.getProfileStorageDirectory?.()
  const id = directory ? basename(directory) : DEFAULT_LOCAL_ORCA_PROFILE_ID
  const previous = profiles.get(db)
  if ((previous || initialized.has(db)) && (previous?.id ?? DEFAULT_LOCAL_ORCA_PROFILE_ID) !== id) {
    throw new Error('A profile switch requires a new orchestration connection.')
  }
  profiles.set(db, { id, store })
}

function claimExistingGroups({ db }: OrchestrationDbConnection, { store, id }: Profile) {
  const pending = db
    .prepare(`SELECT id, json_extract(record, '$.folderWorkspaceId') AS home
    FROM bot_groups WHERE profile_id IS NULL AND json_valid(record)`)
    .all()
  if (!pending.length) {
    return
  }
  // The group home survives a full roster turnover. Only pre-home records need old bot IDs.
  const homes = new Set(store.getFolderWorkspaces?.().map((w) => w.id))
  const claim = db.prepare(
    'UPDATE bot_groups SET profile_id = ? WHERE id = ? AND profile_id IS NULL'
  )
  let bots: Set<string> | undefined
  for (const row of pending) {
    if (typeof row.home === 'string') {
      if (homes.has(row.home)) {
        claim.run(id, String(row.id))
      }
      continue
    }
    const old = db
      .prepare('SELECT record FROM bot_groups WHERE id = ? AND profile_id IS NULL')
      .get(String(row.id))
    if (!old) {
      continue
    }
    const legacy = LegacyBotGroupSchema.safeParse(JSON.parse(String(old.record))).data
    if (legacy && legacy.id === row.id) {
      bots ??= new Set(store.getBots?.().map((b) => b.id))
      if (legacy.members.some((m) => bots?.has(m.botId))) {
        claim.run(id, legacy.id)
      }
    }
  }
}

export function ensureBotGroupProfile(conn: OrchestrationDbConnection) {
  const { db } = conn
  const profile = profiles.get(db)
  if (
    !db.prepare("SELECT 1 FROM pragma_table_info('bot_groups') WHERE name = 'profile_id'").get()
  ) {
    db.exec('ALTER TABLE bot_groups ADD COLUMN profile_id TEXT')
  }
  db.exec(`CREATE INDEX IF NOT EXISTS bot_groups_by_profile ON bot_groups(profile_id);
    CREATE TEMP TABLE IF NOT EXISTS bot_group_scope (slot INTEGER PRIMARY KEY, id TEXT NOT NULL);`)
  db.prepare('INSERT OR IGNORE INTO temp.bot_group_scope VALUES (1, ?)').run(
    profile?.id ?? DEFAULT_LOCAL_ORCA_PROFILE_ID
  )
  if (profile) {
    claimExistingGroups(conn, profile)
  }
  db.exec(`CREATE TEMP VIEW IF NOT EXISTS active_bot_groups AS
      SELECT rowid AS ordinal,id,record FROM main.bot_groups
      WHERE profile_id = (SELECT id FROM bot_group_scope WHERE slot = 1);
    CREATE TEMP VIEW IF NOT EXISTS active_bot_group_messages AS
      SELECT * FROM main.bot_group_messages WHERE group_id IN (SELECT id FROM active_bot_groups);
    CREATE TEMP VIEW IF NOT EXISTS active_bot_group_operations AS
      SELECT o.* FROM main.bot_group_operations o JOIN active_bot_group_messages m ON m.id = o.message_id;`)
  initialized.add(db)
}

// Local knowledge reads the receipt connection before the first group catalog request.
export function readGroupRecord(conn: OrchestrationDbConnection, id: string) {
  if (!initialized.has(conn.db)) {
    if (
      !conn.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='bot_groups'").get()
    ) {
      throw new Error('Group not found.')
    }
    ensureBotGroupProfile(conn)
  }
  const row = conn.db.prepare('SELECT record FROM active_bot_groups WHERE id = ?').get(id)
  if (!row) {
    throw new Error('Group not found.')
  }
  return String(row.record)
}

export function requireBotGroup({ db }: OrchestrationDbConnection, id: string) {
  if (!db.prepare('SELECT 1 FROM active_bot_groups WHERE id = ?').get(id)) {
    throw new Error('Group not found.')
  }
}

export function writeBotGroup({ db }: OrchestrationDbConnection, id: string, record: string) {
  const saved = db
    .prepare(`INSERT INTO bot_groups(id, record, profile_id)
    VALUES (?, ?, (SELECT id FROM bot_group_scope WHERE slot = 1))
    ON CONFLICT(id) DO UPDATE SET record = excluded.record WHERE profile_id = excluded.profile_id`)
    .run(id, record)
  if (!saved.changes) {
    throw new Error('Group not found.')
  }
}

export function readRecords(conn: OrchestrationDbConnection): unknown[] {
  return conn.db
    .prepare('SELECT record FROM active_bot_groups ORDER BY ordinal')
    .all()
    .map((row) => JSON.parse(String(row.record)))
}
