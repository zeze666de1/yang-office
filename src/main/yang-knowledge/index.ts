import type { Store } from '../persistence/loading-store/store'
import type { KnowledgeReply, KnowledgeScope } from '../../shared/yang-knowledge'
import { DEFAULT_LOCAL_ORCA_PROFILE_ID } from '../../shared/orca-profiles/orca-profiles'

async function createHandler(store?: Store) {
  const [
    { createGateway },
    { connect },
    { createRegistry },
    { manageSchema },
    { getProfileUserDataPath, getOrcaProfileDirectory },
    { openBookmarks }
  ] = await Promise.all([
    import('./gateway'),
    import('./sources'),
    import('./registry'),
    import('./policy'),
    import('../orca-profiles/profile-storage-paths'),
    import('./bookmarks')
  ])
  // Only the original local company owns the pre-profile bindings and bookmarks.
  const profile = store?.getProfileStorageDirectory()
  const root =
    profile && profile !== getOrcaProfileDirectory(DEFAULT_LOCAL_ORCA_PROFILE_ID)
      ? profile
      : getProfileUserDataPath()
  const registry = createRegistry(root, store)
  const run = createGateway(registry.load, connect, openBookmarks(root), registry.generation)
  return async (request: unknown, trusted?: KnowledgeScope): Promise<KnowledgeReply> => {
    const parsed = manageSchema.safeParse(request)
    if (!parsed.success) {
      return run(request, trusted)
    }
    if (trusted !== undefined) {
      return { action: 'error', reason: 'denied' }
    }
    return registry.manage(parsed.data)
  }
}

let handler: ReturnType<typeof createHandler> | undefined
let activeStore: Store | undefined
export async function handleKnowledge(
  request: unknown,
  trusted?: KnowledgeScope,
  store?: Store
): Promise<KnowledgeReply> {
  if (!handler || store !== activeStore) {
    activeStore = store
    handler = createHandler(store)
  }
  try {
    return await (
      await handler
    )(request, trusted)
  } catch {
    return { action: 'error', reason: 'unavailable' }
  }
}
