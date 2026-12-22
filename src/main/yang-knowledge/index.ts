import type { Store } from '../persistence/loading-store/store'
import type { KnowledgeReply, KnowledgeScope } from '../../shared/yang-knowledge'

async function createHandler(store?: Store) {
  const [
    { createGateway },
    { connect },
    { createRegistry },
    { manageSchema },
    { getProfileUserDataPath },
    { openBookmarks }
  ] = await Promise.all([
    import('./gateway'),
    import('./sources'),
    import('./registry'),
    import('./policy'),
    import('../orca-profiles/profile-storage-paths'),
    import('./bookmarks')
  ])
  const registry = createRegistry(getProfileUserDataPath(), store)
  const run = createGateway(registry.load, connect, openBookmarks(getProfileUserDataPath()))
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
