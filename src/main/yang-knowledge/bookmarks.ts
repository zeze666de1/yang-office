import { randomUUID, createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { KnowledgeBookmark, KnowledgeTarget } from '../../shared/yang-knowledge'
import { writeFileAtomicallyIfUnchanged } from '../filesystem/atomic-file-publication'
import type { Reference, Binding } from './policy'

const marks = z
  .array(
    z.strictObject({
      id: z.uuid(),
      personId: z.string(),
      projectId: z.string(),
      taskId: z.string().optional(),
      sourceId: z.string(),
      binding: z.string(),
      digest: z.string(),
      title: z.string(),
      reference: z.string(),
      version: z.string().optional(),
      shared: z.boolean()
    })
  )
  .max(1024)
export type Mark = z.output<typeof marks>[number]
export function fingerprint(text: string) {
  return createHash('sha256').update(text).digest('hex')
}
export function forSource(mark: Mark, source: Binding) {
  return mark.sourceId === source.id && mark.binding === fingerprint(JSON.stringify(source))
}
export function describe({
  id,
  taskId,
  sourceId,
  title,
  reference,
  shared
}: Mark): KnowledgeBookmark {
  return { id, taskId, sourceId, title, reference, shared }
}
export function openBookmarks(root: string) {
  const path = join(root, 'yang-knowledge-bookmarks.json')
  async function snapshot(scope: KnowledgeTarget) {
    let raw: string | null = null
    try {
      raw = await readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
    const all = marks.parse(JSON.parse(raw ?? '[]'))
    const items = all.filter(
      (i) =>
        i.personId === scope.personId &&
        i.projectId === scope.projectId &&
        (!i.taskId || i.taskId === scope.taskId)
    )
    return {
      items,
      save: (remove?: Mark, add?: Mark) => {
        const next = all.filter((i) => i !== remove)
        if (add) {
          next.push(add)
        }
        if (
          !writeFileAtomicallyIfUnchanged(path, raw, JSON.stringify(marks.parse(next)), {
            mode: 0o600
          })
        ) {
          throw new Error('Conflict')
        }
      }
    }
  }
  return {
    snapshot,
    async pin(
      scope: KnowledgeTarget,
      source: Binding,
      hit: Reference,
      digest: string,
      shared: boolean
    ) {
      const { items, save } = await snapshot(scope)
      const previous = items.find(
        (i) =>
          i.taskId === scope.taskId && i.sourceId === source.id && i.reference === hit.reference
      )
      save(previous, {
        id: randomUUID(),
        personId: scope.personId,
        projectId: scope.projectId,
        taskId: scope.taskId,
        sourceId: source.id,
        binding: fingerprint(JSON.stringify(source)),
        title: hit.title,
        reference: hit.reference,
        version: hit.version,
        digest,
        shared
      })
    }
  }
}
