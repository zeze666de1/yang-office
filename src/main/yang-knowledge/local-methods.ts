import { dirname } from 'node:path'
import { getOrcaProfileDataFile } from '../../shared/orca-profiles/profile-state-storage-paths'
import type { KnowledgeScope } from '../../shared/yang-knowledge'
import type { Store } from '../persistence/loading-store/store'
import { getBotGroup } from '../runtime/orchestration/db/bot-groups/bot-group-store-db'
import { orchestrationDbFile } from '../runtime/orchestration/db/orchestration-db-file'
import Database from '../sqlite/sync-database'
import type { Binding } from './policy'

// A local grant follows the current native roster. No per-seat copies or background jobs.
function localSeat(root: string, store: Store, scope: KnowledgeScope) {
  try {
    if (
      store.getProfileStorageDirectory() !==
        dirname(getOrcaProfileDataFile('local-default', root)) ||
      !store.getBots().some((bot) => bot.id === scope.personId && bot.hostId === 'local')
    ) {
      return false
    }
    const db = new Database(orchestrationDbFile(root), {
      readonly: true,
      fileMustExist: true,
      timeout: 200
    })
    try {
      const group = getBotGroup.call({ db }, scope.projectId)
      return (
        group.hostId === 'local' &&
        !group.remoteMembers?.length &&
        group.members.some((m) => m.botId === scope.personId)
      )
    } finally {
      db.close()
    }
  } catch {
    return false
  }
}

export function withLocalMethods(
  configured: Binding[],
  added: Binding[],
  root: string,
  store?: Store,
  scope?: KnowledgeScope
): Binding[] {
  const rows = configured.filter((s) => s.kind !== 'federated' || !s.localMethods)
  if (!scope || !store || configured.length === rows.length || !localSeat(root, store, scope)) {
    return rows
  }
  for (const item of configured) {
    if (item.kind !== 'federated' || !item.localMethods) {
      continue
    }
    if (
      [...rows, ...added].some(
        (s) => s.personId === scope.personId && s.projectId === scope.projectId && s.id === item.id
      )
    ) {
      continue
    }
    const grant = { ...item, personId: scope.personId, projectId: scope.projectId }
    delete grant.localMethods
    rows.push(grant)
  }
  return rows
}
