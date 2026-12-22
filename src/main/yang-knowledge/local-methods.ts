import { dirname } from 'node:path'
import { getOrcaProfileDataFile } from '../../shared/orca-profiles/profile-state-storage-paths'
import type { KnowledgeScope } from '../../shared/yang-knowledge'
import type { Store } from '../persistence/loading-store/store'
import type { Binding } from './policy'

// A local grant follows the current native roster. No per-seat copies or background jobs.
async function localSeat(root: string, store: Store, scope: KnowledgeScope) {
  try {
    // Use the exact desktop owner that registered this IPC. Never open a second connection
    // or cache membership across roster edits, a profile switch or shutdown.
    const { mainProcessState: state } = await import('../startup/main-process-state')
    if (
      state.isQuitting ||
      state.store !== store ||
      store.getProfileStorageDirectory() !==
        dirname(getOrcaProfileDataFile('local-default', root)) ||
      !store.getBots().some((bot) => bot.id === scope.personId && bot.hostId === 'local')
    ) {
      return false
    }
    const group = state.core.runtime
      ?.getExistingOrchestrationDbForReceipts()
      ?.getBotGroup(scope.projectId)
    return (
      group?.hostId === 'local' &&
      !group.remoteMembers?.length &&
      group.members.some((m) => m.botId === scope.personId)
    )
  } catch {
    return false
  }
}

export async function withLocalMethods(
  configured: Binding[],
  added: Binding[],
  root: string,
  store?: Store,
  scope?: KnowledgeScope
): Promise<Binding[]> {
  const rows = configured.filter((s) => s.kind !== 'federated' || !s.localMethods)
  if (
    !scope ||
    !store ||
    configured.length === rows.length ||
    !(await localSeat(root, store, scope))
  ) {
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
