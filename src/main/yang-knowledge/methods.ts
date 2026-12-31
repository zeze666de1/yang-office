import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { citationExcerptLimit } from '../../shared/yang-knowledge/context'
import { federated } from './federation'
import type { Binding } from './policy'
import type { KnowledgeReply } from '../../shared/yang-knowledge'

type Vault = Extract<Binding, { kind: 'federated' }>
const excerpts = lazyZodSchema(() =>
  z.array(
    z.object({
      sourceId: z.string(),
      title: z.string().min(1).max(512),
      reference: z.string().min(1).max(2048),
      text: z.string().min(1).max(citationExcerptLimit)
    })
  )
)

// A single federated publication can exceed 500 MB. Rank the two scoped vaults in one read.
export async function matchMethods(
  sources: Binding[],
  terms: string[],
  ids: string[] | undefined,
  allowed: () => Promise<Binding[]>
): Promise<Extract<KnowledgeReply, { action: 'methods' }>> {
  const groups = new Map<string, Vault[]>()
  const active = sources
    .filter(
      (s): s is Vault =>
        s.kind === 'federated' &&
        (ids ? ids.includes(s.id) : Boolean(s.methodVersions && s.noteIds?.length))
    )
    .slice(0, 4)
  for (const source of active) {
    groups.set(source.workspaceRoot, [...(groups.get(source.workspaceRoot) ?? []), source])
  }
  let unavailable = 0
  const hits = await Promise.all(
    [...groups.values()].map(async (group) => {
      const check = async () => {
        const grants = (await allowed()).map((s) => JSON.stringify(s))
        if (group.some((s) => !grants.includes(JSON.stringify(s)))) {
          throw new Error('Grant changed')
        }
      }
      try {
        const result = await federated(group[0]!, check).methods(group, terms)
        await check()
        return excerpts
          .parse(result)
          .filter((item) =>
            group.some(
              (s) => s.id === item.sourceId && (!s.noteIds || s.noteIds.includes(item.reference))
            )
          )
      } catch {
        unavailable++
        return []
      }
    })
  )
  const ranked = hits
    .flat()
    .map((hit) => {
      const title = hit.title.toLowerCase()
      const score = terms
        .filter((t) => title.includes(t))
        .reduce((sum, t) => sum + Math.min(6, t.length), 0)
      return { hit, score }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
  const first = ranked[0]
  const items = first && (!ranked[1] || first.score > ranked[1].score) ? [first.hit] : []
  return { action: 'methods', items, unavailable }
}
