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
export function preferenceKey(t: KnowledgeTarget, mode: 'selected' | 'person' | 'project') {
  return JSON.stringify([
    mode === 'selected' ? 'yang.knowledge.context' : `yang.knowledge.use.${mode}`,
    t.personId,
    t.projectId,
    ...(t.taskId ? [t.taskId] : [])
  ])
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
  const setting = preference(
    { personId: input.personId, projectId: input.projectId, taskId: input.taskId },
    input.audience ?? 'project'
  )
  return collectContext(
    { ...input, query: input.query ?? (setting.query || undefined) },
    request,
    setting.unset ? undefined : setting.ids
  )
}
