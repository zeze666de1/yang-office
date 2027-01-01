'use strict'
const fs = require('node:fs')
const { join, resolve, basename } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { createHash } = require('node:crypto')
const { createRequire } = require('node:module')
const {
  check,
  regular,
  directory,
  child,
  inventory,
  digest: fileDigest,
  projectReference,
  historyBoundary,
  offlineDatabase,
  readJSON,
  writeJSON,
  publishNew,
  overlaps
} = require('./profile-files.cjs')
const project = resolve(__dirname, '../../..')
const profileId = 'local-default'
const r = createRequire(join(project, 'package.json'))
process.env.ORCA_BACKGROUND_LAUNCH = '1'
r('tsx/cjs')
const src = (name) => r(`./src/${name}.ts`)
const persist = (name) => src(`main/persistence/profile-state/${name}`)
const { getOrcaProfileStateDatabaseFile } = src('shared/orca-profiles/profile-state-storage-paths')
const { BotSchema } = src('shared/bots/bot-record-schemas')
const { LOOK_AROUND_DEFAULTS } = src('shared/bots/bot-look-around')
const { redactBotText } = src('shared/bots/bot-text-scan')
const { writeBotHome, localBotHomeFilesystem } = src('main/bots/bot-home')
const { readMemory, memorySummary, writeMemory } = require('./profile-memory.cjs')
const { listBotGroupListing } = src('main/runtime/orchestration/db/bot-groups/bot-group-store-db')
const { listBotGroupMessages, listPendingBotGroupTurns } = src(
  'main/runtime/orchestration/db/bot-groups/bot-group-messages-db'
)
const { readProfileStateRevision } = persist('database/profile-state-revision')
const { readProfileStateDomainsWithRevisionFromDatabase } = persist(
  'documents/profile-state-domain-reader'
)
const { hasProfileStateAuthorityMarker, ensureProfileStateAuthorityMarker } = persist(
  'database/profile-state-authority-marker'
)
const { validateProfileStateSnapshot } = persist('documents/profile-state-documents')
const { openProfileStateDatabaseReadOnly, openWritableProfileStateDatabase } = persist(
  'database/profile-state-database'
)
const { writeProfileStateDomains } = persist('documents/profile-state-domain-writes')
const { loadOrCreateProfileIndex } = src('main/orca-profiles/profile-index-store')
const { OrchestrationDb } = src('main/runtime/orchestration/db/orchestration-db')
const domainKeys = [
  'bots',
  'projectGroups',
  'folderWorkspaces',
  'repos',
  'projects',
  'botsPermissionDefaultMigrated',
  'automations'
]
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const all = (db, q, ...args) => db.prepare(q).all(...args)
const one = (db, q, ...args) => db.prepare(q).get(...args)
function readOnly(file, fn) {
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=1200; BEGIN')
    return fn(db)
  } finally {
    db.close()
  }
}
function unique(list, key, label) {
  const ids = new Set(list.map((a) => a[key]))
  check(!ids.has(null) && !ids.has(undefined) && ids.size === list.length, label)
}
function botForSandbox(row) {
  const { model, effort, projectId, ...rest } = row
  const bot = BotSchema.parse({
    ...rest,
    ...(projectId ? { projectId } : {}),
    paused: true,
    chatSessionId: null,
    launch: { ...(model ? { model } : {}), options: effort ? { effort } : {} },
    notifications: { needsPermission: false, taskComplete: false, couldNotFinish: false },
    lookAround: { ...LOOK_AROUND_DEFAULTS, on: false },
    tidyUp: { on: false },
    members: [],
    slack: null,
    github: null,
    linear: null
  })
  check(
    bot.hostId === 'local' && !bot.lookAround.on && !bot.tidyUp.on && bot.paused,
    'bot controls'
  )
  check(
    (bot.launch?.model ?? null) === model && (bot.launch?.options?.effort ?? null) === effort,
    'agent options'
  )
  return bot
}
// The live store creates temporary views and claims old homes. Keep the offline snapshot query-only.
function offlineGroupReader(db, profile) {
  const owner = one(db, "SELECT 1 FROM pragma_table_info('bot_groups') WHERE name = 'profile_id'")
    ? 'profile_id'
    : 'NULL'
  const homes = JSON.stringify(profile.folderWorkspaces.map((w) => w.id))
  const scope = `WITH active_bot_groups AS (
      SELECT rowid AS ordinal, id, record FROM main.bot_groups
      WHERE ${owner} = ? OR (${owner} IS NULL AND
        json_extract(record, '$.folderWorkspaceId') IN (SELECT value FROM json_each(?)))
    ), active_bot_group_messages AS (
      SELECT * FROM main.bot_group_messages WHERE group_id IN (SELECT id FROM active_bot_groups)
    )`
  function prepare(sql) {
    const statement = db.prepare(`${scope} ${sql}`)
    return {
      all: (...args) => statement.all(profileId, homes, ...args),
      get: (...args) => statement.get(profileId, homes, ...args)
    }
  }
  return { db: { prepare } }
}

function rooms(file, profile, historyOnly = false) {
  return readOnly(file, (db) => {
    const reader = offlineGroupReader(db, profile)
    const groups = listBotGroupListing.call(reader).sort((a, b) => a.id.localeCompare(b.id))
    check(groups.length === one(db, 'SELECT count(*) n FROM bot_groups').n, 'native group parsing')
    const messages = groups
      .flatMap((g) => listBotGroupMessages.call(reader, g.id, -1))
      .sort((a, b) => a.sequence - b.sequence)
    check(
      messages.length === one(db, 'SELECT count(*) n FROM bot_group_messages').n,
      'native history parsing'
    )
    const sidebars = all(
      db,
      'SELECT group_id, latest FROM bot_group_sidebar WHERE latest IS NOT NULL ORDER BY group_id'
    ).map((s) => ({ id: s.group_id, latest: JSON.parse(s.latest) }))
    const pending = listPendingBotGroupTurns.call(reader).length
    const queues = Object.fromEntries(
      [
        'bot_group_pending',
        'bot_group_mail_reply_wakes',
        'bot_group_reply_intents',
        'bot_group_remote_asks',
        'bot_group_worker_operations'
      ].map((k) => [k, one(db, `SELECT count(*) n FROM ${k}`).n])
    )
    const operations = all(
      db,
      'SELECT operation_id, message_id FROM bot_group_operations ORDER BY operation_id'
    )
    if (!historyOnly) {
      check(
        pending === 0 && Object.values(queues).every((x) => x === 0),
        'source or destination has an unfinished/remote dispatch'
      )
      check(
        messages.every(
          (m, i) =>
            m.sequence === i + 1 &&
            !m.remoteAsks?.length &&
            !m.turns.some((t) => t.workerDispatchIds?.length)
        ),
        'non-portable message sequence or workers'
      )
    }
    return { groups, messages, sidebars, operations, pending, queues }
  })
}
function writeState(dir, domains) {
  fs.mkdirSync(dir, { recursive: true })
  const index = loadOrCreateProfileIndex(dir)
  check(index.activeProfileId === profileId, 'active index')
  const file = getOrcaProfileStateDatabaseFile(profileId, dir)
  const { db } = openWritableProfileStateDatabase(file, profileId)
  try {
    ensureProfileStateAuthorityMarker(file)
    const replacements = Object.entries(domains).map(([domain, value]) => ({
      domain,
      payload: JSON.stringify(value)
    }))
    writeProfileStateDomains(db, { expectedRevision: readProfileStateRevision(db), replacements })
    validateProfileStateSnapshot(db)
  } finally {
    db.close()
  }
}
function writeRooms(dir, room) {
  const db = new OrchestrationDb(join(dir, 'orchestration.db'))
  try {
    db.ensureBotGroupTables()
    db.runBotGroupTransaction(() => {
      for (const { sidebarOrder, latest: _latest, ...group } of room.groups) {
        db.putBotGroup(group)
        if (sidebarOrder != null) {
          db.setBotGroupSidebarOrder(group.id, sidebarOrder)
        }
      }
      for (const { sequence, ...message } of room.messages) {
        const saved = db.appendBotGroupMessage(message, new Map())
        check(saved.sequence === sequence, 'message order')
      }
      for (const {
        id,
        latest: { sequence, tie, replyTie, ...preview }
      } of room.sidebars) {
        db.setBotGroupLatest(
          id,
          preview,
          tie === -1 ? { post: sequence } : { after: sequence, reply: tie, tie: replyTie }
        )
      }
    })
  } finally {
    db.close()
  }
}

const { DirectorySchema, emptyDirectory, cardOf, projectOf } = src('shared/yang-company/directory')
const { deliveryLinks } = src('renderer/src/components/yang/chat/room-receipts')
const { botGroupTurnReplyText } = src('shared/bots/bot-group')
const { root } = require('./profile-files.cjs')
const receiptFolder = 'yang-office-import'
const select = (record, keys) =>
  Object.fromEntries(keys.filter((k) => Object.hasOwn(record, k)).map((k) => [k, record[k]]))

function readState(dir, strict) {
  check(
    readJSON(join(dir, 'orca-profile-index.json')).activeProfileId === profileId,
    'only local-default is supported'
  )
  directory(join(dir, 'profiles'))
  directory(join(dir, 'profiles', profileId))
  const file = getOrcaProfileStateDatabaseFile(profileId, dir)
  check(hasProfileStateAuthorityMarker(file), 'profile authority missing')
  return offlineDatabase(file, (copy) => {
    const { db } = openProfileStateDatabaseReadOnly(copy, profileId)
    try {
      validateProfileStateSnapshot(db)
      const result = readProfileStateDomainsWithRevisionFromDatabase(db, domainKeys, {
        storedDomainLimit: 1000
      })
      check(result.kind === 'values', 'unreadable profile')
      if (strict) {
        check(
          result.storedDomains.every((d) => domainKeys.includes(d)),
          'unexpected domains after import'
        )
      }
      const profile = Object.fromEntries(result.values)
      for (const k of domainKeys.filter((k) => k !== 'botsPermissionDefaultMigrated')) {
        profile[k] ??= []
        check(Array.isArray(profile[k]), 'bad domain shape')
      }
      return { profile, revision: result.revision }
    } finally {
      db.close()
    }
  })
}

function readRooms(dir, profile, historyOnly = false) {
  const db = join(dir, 'orchestration.db')
  if (!fs.existsSync(db)) {
    return { groups: [], messages: [], sidebars: [], operations: [], pending: 0, queues: {} }
  }
  return offlineDatabase(db, (file) => rooms(file, profile, historyOnly))
}

function validateOwners(profile, room) {
  const owners = [...profile.bots, ...room.groups]
  for (const key of ['id', 'folderWorkspaceId']) {
    unique(owners, key, 'ambiguous bot or group identity')
  }
  unique(
    owners.map((o) => ({ folder: o.folder.toLowerCase() })),
    'folder',
    'duplicate home'
  )
  unique(profile.repos, 'id', 'duplicate repository')
  unique(profile.projects, 'id', 'duplicate project')
  unique(profile.folderWorkspaces, 'id', 'duplicate workspace')
  unique(profile.projectGroups, 'id', 'duplicate project group')
  const members = room.groups.flatMap((g) => g.members)
  unique(members, 'sessionId', 'ambiguous member session')
  const bots = new Set(profile.bots.map((b) => b.id))
  const parents = new Set()
  for (const owner of owners) {
    check(owner.hostId === 'local', 'remote home not supported')
    child('bots', owner.folder)
    const workspace = profile.folderWorkspaces.find((w) => w.id === owner.folderWorkspaceId)
    const parent = profile.projectGroups.find((g) => g.id === workspace?.projectGroupId)
    check(
      workspace &&
        !workspace.connectionId &&
        parent &&
        !parent.connectionId &&
        parent.parentPath &&
        resolve(workspace.folderPath) === child(resolve(parent.parentPath), owner.folder),
      'workspace ownership mismatch'
    )
    parents.add(parent.id)
  }
  check(parents.size <= 1, 'ambiguous bot directory')
  const sessions = new Map()
  for (const group of room.groups) {
    check(
      !group.remoteMembers?.length && group.members.every((m) => bots.has(m.botId)),
      'non-local group member'
    )
    unique(group.members, 'botId', 'duplicate member')
    if (group.replyMode.kind === 'bot') {
      check(
        group.members.some((m) => m.botId === group.replyMode.botId),
        'missing group lead'
      )
    }
    sessions.set(group.id, new Map(group.members.map((m) => [m.botId, m.sessionId])))
  }
  for (const message of room.messages) {
    check(
      message.turns.every((t) => sessions.get(message.groupId)?.get(t.botId) === t.sessionId),
      'history member mismatch'
    )
    for (const text of [
      message.text,
      ...message.turns.map((t) => botGroupTurnReplyText(t.reply, t.answer))
    ]) {
      check(!text || !redactBotText(text).leftOut, 'review sensitive text offline before import')
    }
  }
  return { owners, parents }
}

function botSource(raw) {
  const data = select(raw, [
    'id',
    'name',
    'hostId',
    'folder',
    'folderWorkspaceId',
    'agent',
    'avatar',
    'avatarColor',
    'avatarOutfit',
    'createdAt',
    'updatedAt',
    'projectId'
  ])
  return botForSandbox({
    ...data,
    model: raw.launch?.model ?? null,
    effort: raw.launch?.options?.effort ?? null
  })
}

function projectedHomes(source, profile, includeMemory = false) {
  return profile.bots.map((bot) => {
    const home = directory(child(source, bot.folder))
    const data = readJSON(join(home, 'bot.json'))
    check(
      data.id === bot.id && data.name === bot.name && data.agent === bot.agent,
      'bot home mismatch'
    )
    const soul = redactBotText(fs.readFileSync(regular(join(home, 'SOUL.md')), 'utf8'))
    return {
      bot,
      soul: soul.text,
      masked: soul.leftOut,
      memory: includeMemory ? readMemory(home) : []
    }
  })
}

function projectPaths(source, profile, parents, owners, target, mapping, homesDir) {
  check(mapping && typeof mapping === 'object' && !Array.isArray(mapping), 'expected repo mapping')
  const keys = Object.keys(mapping)
  const botRoot = join(target, 'bots')
  const repos = profile.repos
    .filter((repo) => repo.kind === 'folder' && !repo.connectionId)
    .map((repo) => {
      const linked = Object.hasOwn(mapping, repo.id)
      const projectPath = linked
        ? projectReference(mapping[repo.id], repo.path)
        : child(join(target, 'project-roots'), repo.id)
      if (linked) {
        check(
          ![source, homesDir, target].some(
            (d) => overlaps(d, projectPath) || overlaps(projectPath, d)
          ),
          'project overlaps profile'
        )
      }
      return {
        ...select(repo, ['id', 'displayName', 'badgeColor', 'kind', 'addedAt']),
        path: projectPath
      }
    })
  check(
    keys.every((id) => repos.some((repo) => repo.id === id)),
    'unrecognized project id'
  )
  unique(
    repos.map((repo) => ({ path: repo.path.toLowerCase() })),
    'path',
    'duplicate project path'
  )
  const projects = profile.projects
    .filter(
      (p) =>
        p.sourceRepoIds?.length && p.sourceRepoIds.every((id) => repos.some((r) => r.id === id))
    )
    .map((p) =>
      select(p, [
        'id',
        'displayName',
        'badgeColor',
        'kind',
        'sourceRepoIds',
        'createdAt',
        'updatedAt'
      ])
    )
  const projectGroups = profile.projectGroups
    .filter((g) => parents.has(g.id))
    .map((g) => ({
      ...select(g, [
        'id',
        'name',
        'createdFrom',
        'tabOrder',
        'isCollapsed',
        'color',
        'createdAt',
        'updatedAt'
      ]),
      parentPath: botRoot,
      connectionId: null,
      parentGroupId: null
    }))
  const folderWorkspaces = profile.folderWorkspaces
    .filter((w) => owners.some((o) => o.folderWorkspaceId === w.id))
    .map((w) => ({
      ...select(w, [
        'id',
        'projectGroupId',
        'name',
        'creatorProvenance',
        'isArchived',
        'isUnread',
        'isPinned',
        'sortOrder',
        'createdWithAgent',
        'lastActivityAt',
        'createdAt',
        'updatedAt'
      ]),
      folderPath: child(botRoot, basename(w.folderPath)),
      connectionId: null,
      linkedTask: null,
      linkedTaskSourceContext: null,
      comment: ''
    }))
  const bots = profile.bots.map(botSource)
  for (const bot of bots) {
    check(
      !bot.projectId || projects.some((p) => p.id === bot.projectId),
      'bot requires unsupported project'
    )
  }
  return {
    bots,
    projectGroups,
    folderWorkspaces,
    repos,
    projects,
    botsPermissionDefaultMigrated: true,
    automations: []
  }
}

function officeDirectory(value, bots, groups) {
  const dir = value ? DirectorySchema.parse(value) : emptyDirectory()
  check(
    dir.cards.every((c) => bots.some((b) => b.id === c.botId)) &&
      dir.projects.every((p) =>
        groups.some(
          (g) => g.id === p.groupId && (!p.leadId || g.members.some((m) => m.botId === p.leadId))
        )
      ),
    'office directory ownership'
  )
  return DirectorySchema.parse({
    ...dir,
    cards: bots.map((b) => cardOf(dir, b)),
    projects: groups.map((g) => projectOf(dir, g))
  })
}

function metrics(profile, room) {
  const links = new Set(
    room.messages.flatMap((m) => m.turns.flatMap((t) => deliveryLinks(t).map((l) => l.path)))
  )
  return {
    bots: profile.bots.length,
    paused: profile.bots.filter((b) => b.paused).length,
    groups: room.groups.length,
    memberships: room.groups.reduce((n, g) => n + g.members.length, 0),
    messages: room.messages.length,
    operations: room.operations.length,
    deliveryLinks: links.size,
    projects: profile.projects.length,
    schedules: profile.automations.length,
    pending: room.pending
  }
}

function fingerprints(profile, room, homes, dir) {
  return {
    profile: Object.fromEntries(domainKeys.map((k) => [k, digest(profile[k])])),
    groups: digest(room.groups),
    messages: digest(room.messages),
    operations: digest(room.operations),
    sidebars: digest(room.sidebars),
    homes: digest(homes.map((h) => [h.bot.id, h.soul])),
    directory: digest(dir)
  }
}

function verify(stage, target = stage) {
  const receipts = directory(join(stage, receiptFolder))
  const receipt = readJSON(join(receipts, 'receipt.json'))
  check(receipt.version === 1, 'unknown receipt')
  if (receipt.historySha256 !== undefined) {
    check(
      fileDigest(regular(join(receipts, 'history.json'))) === receipt.historySha256,
      'history changed after import'
    )
  }
  check(
    receipt.homeFiles === digest(inventory(join(stage, 'bots'))),
    'employee files changed after import'
  )
  const { profile } = readState(stage, true)
  const room = readRooms(stage, profile)
  validateOwners(profile, room)
  check(
    profile.automations.length === 0 &&
      profile.bots.every(
        (b) =>
          b.paused &&
          !b.chatSessionId &&
          !b.lookAround.on &&
          !b.tidyUp.on &&
          !b.members.length &&
          !b.slack &&
          !b.github &&
          !b.linear
      ),
    'import is not dormant'
  )
  check(
    profile.projectGroups.every((g) => g.parentPath === join(target, 'bots')),
    'wrong bot root'
  )
  for (const group of room.groups) {
    directory(child(directory(join(stage, 'bots')), group.folder))
  }
  for (const repo of profile.repos) {
    if (overlaps(join(target, 'project-roots'), repo.path)) {
      directory(child(directory(join(stage, 'project-roots')), repo.id))
    } else {
      projectReference(repo.path, repo.path)
      check(
        !overlaps(target, repo.path) && !overlaps(repo.path, target),
        'project overlaps profile'
      )
    }
  }
  if (receipt.summary.edition || receipt.editionSha256 !== undefined) {
    check(
      receipt.summary.edition &&
        receipt.editionSha256 ===
          digest(require('./profile-edition.cjs').editionFiles(stage, receipt.summary.edition)),
      'delivery files changed after import'
    )
  }
  const homes = projectedHomes(directory(join(stage, 'bots')), profile)
  const dir = DirectorySchema.parse(readJSON(join(receipts, 'directory.json')))
  check(
    digest(receipt.hashes) === digest(fingerprints(profile, room, homes, dir)),
    'import readback mismatch'
  )
  return { ...metrics(profile, room), ...receipt.summary, verified: true }
}

async function run(action, options) {
  if (action === 'verify') {
    return verify(root(options.target))
  }
  const source = root(options.source)
  const { profile, revision } = readState(source, false)
  const room = readRooms(source, profile, action === 'history')
  if (action === 'history') {
    return require('./history.cjs').history(source, options, profile, room, readOnly)
  }
  const { owners, parents } = validateOwners(profile, room)
  const homesDir = root(options.homes ?? join(source, 'bots'))
  const homes = projectedHomes(homesDir, profile, options.memory)
  const memoryReport = options.memory ? { memory: memorySummary(homes) } : {}
  if (action === 'inspect') {
    return {
      ...metrics(profile, room),
      ...(options.editions && {
        editions: require('./profile-edition.cjs').listEditions(source, profile, readOnly)
      }),
      ...memoryReport,
      sourceRevision: revision,
      folderRepoIds: profile.repos
        .filter((repo) => repo.kind === 'folder' && !repo.connectionId)
        .map((repo) => repo.id)
    }
  }
  const target = root(options.target, true)
  const mapping = options.projects ? readJSON(options.projects) : {}
  const domains = projectPaths(source, profile, parents, owners, target, mapping, homesDir)
  const dir = officeDirectory(
    options.directory ? readJSON(options.directory) : null,
    domains.bots,
    room.groups
  )
  const summary = {
    ...memoryReport,
    sourceRevision: revision,
    excludedSchedules: profile.automations.length,
    excludedProjects: profile.projects.length - domains.projects.length,
    linkedProjects: Object.keys(mapping).length,
    maskedSoulLines: homes.reduce((n, h) => n + h.masked, 0),
    privateSessionsImported: 0
  }
  const inputs = [source, homesDir, ...Object.values(mapping)]
  const edition = options.edition && require('./profile-edition.cjs')
  const work = edition && historyBoundary(options['work-root'])
  if (work) {
    inputs.push(work)
  }
  return publishNew(target, inputs, async (stage) => {
    const receipts = join(stage, receiptFolder)
    // Read the same offline company before detaching private sessions. Publish only
    // when both the normal import and its optional read-only archive verify.
    const history = options.history
      ? await require('./history.cjs').history(
          source,
          { target: receipts, files: options.files },
          profile,
          room,
          readOnly
        )
      : null
    if (!history) {
      fs.mkdirSync(receipts)
    }
    fs.mkdirSync(join(stage, 'bots'))
    fs.mkdirSync(join(stage, 'project-roots'))
    for (const repo of domains.repos) {
      if (!Object.hasOwn(mapping, repo.id)) {
        fs.mkdirSync(child(join(stage, 'project-roots'), repo.id))
      }
    }
    for (const { bot, soul, memory } of homes) {
      const folder = child(join(stage, 'bots'), bot.folder)
      await writeMemory(folder, memory)
      await writeBotHome(
        localBotHomeFilesystem,
        folder,
        domains.bots.find((b) => b.id === bot.id),
        soul
      )
    }
    for (const group of room.groups) {
      fs.mkdirSync(child(join(stage, 'bots'), group.folder))
    }
    writeState(stage, domains)
    writeRooms(stage, room)
    if (edition) {
      summary.edition = await edition.importEdition({
        id: options.edition,
        source,
        work,
        stage,
        target,
        profile,
        domains,
        dir,
        room,
        readOnly,
        homesDir
      })
    }
    writeJSON(join(receipts, 'directory.json'), dir)
    writeJSON(join(receipts, 'receipt.json'), {
      version: 1,
      ...(history && { historySha256: fileDigest(join(receipts, 'history.json')) }),
      ...(edition && {
        editionSha256: digest(edition.editionFiles(stage, summary.edition))
      }),
      homeFiles: digest(inventory(join(stage, 'bots'))),
      summary: history ? { ...summary, history } : summary,
      hashes: fingerprints(domains, room, homes, dir)
    })
    const readback = verify(stage, target)
    check(
      readState(source, false).revision === revision &&
        digest(readRooms(source, profile)) === digest(room) &&
        digest(projectedHomes(homesDir, profile, options.memory)) === digest(homes),
      'source changed during import'
    )
    return readback
  })
}
module.exports = { run, writeState, writeRooms }
