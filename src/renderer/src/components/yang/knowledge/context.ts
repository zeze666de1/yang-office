import type { KnowledgeTarget } from '../../../../../shared/yang-knowledge'
import {
  collectContext,
  type KnowledgeContextInput,
  type KnowledgeContext
} from '../../../../../shared/yang-knowledge/context'
export type {
  KnowledgeContextInput,
  KnowledgeContext
} from '../../../../../shared/yang-knowledge/context'
import { request } from './request'
import { companyKey } from '../company/profile-key'
import { verifiedDirectory } from '../company/directory-store'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { knowledgeRoom } from '../../../../../shared/yang-knowledge/room'
export function preferenceKey(t: KnowledgeTarget, mode: 'selected' | 'person' | 'project') {
  return companyKey(
    JSON.stringify([
      mode === 'selected' ? 'yang.knowledge.context' : `yang.knowledge.use.${mode}`,
      t.personId,
      t.projectId,
      ...(t.taskId ? [t.taskId] : [])
    ])
  )
}
type Setting = { ids: string[]; query?: string; unset?: boolean }
export function preference(t: KnowledgeTarget, mode: 'selected' | 'person' | 'project'): Setting {
  try {
    const value = localStorage.getItem(preferenceKey(t, mode))
    if (value === null && t.taskId) {
      return preference({ personId: t.personId, projectId: t.projectId }, mode)
    }
    if (value === null) {
      return { ids: [], unset: true }
    }
    const raw: unknown = JSON.parse(value)
    const data = raw && typeof raw === 'object' && 'ids' in raw ? raw : { ids: raw }
    const query =
      'query' in data && typeof data.query === 'string'
        ? data.query.trim().slice(0, 500)
        : undefined
    return {
      ids: Array.isArray(data.ids)
        ? data.ids.filter((key): key is string => typeof key === 'string')
        : [],
      query
    }
  } catch {
    return { ids: [] }
  }
}

export async function getKnowledgeContext(input: KnowledgeContextInput): Promise<KnowledgeContext> {
  if (!input.personId || !input.projectId || input.signal?.aborted) {
    return { text: '', references: [], unavailable: 0 }
  }
  const directory = verifiedDirectory()
  const scope = { personId: input.personId, projectId: input.projectId, taskId: input.taskId }
  const allowed = () =>
    directory &&
    verifiedDirectory() === directory &&
    knowledgeRoom(readBotGroupsOnHost(LOCAL_EXECUTION_HOST_ID) ?? [], directory, scope)
  const target = allowed()
  if (!target) {
    return { text: '', references: [], unavailable: 1 }
  }
  const mode = input.audience ?? 'project'
  const setting = preference(target, mode)
  const current = () =>
    allowed() && JSON.stringify(preference(target, mode)) === JSON.stringify(setting)
  const context = await collectContext(
    { ...input, ...target, query: input.query ?? (setting.query || undefined) },
    async (action) => (current() ? request(action) : { action: 'error', reason: 'denied' }),
    setting.unset ? undefined : setting.ids
  )
  return current() ? context : { text: '', references: [], unavailable: 1 }
}
