import { stripInlineMarkdown } from '../../../../../shared/markdown/markdown-plain-inline'
import type { SessionRow, StaffProposal, WorkshopItem } from './history'

const direct =
  /结合你手头的工作，想想「([^」\n]{1,160})」在哪一步最有用。向(品牌与空间|数智工程)部门提议/u
const suggest =
  /(?:^|\s|[，。！？])(?:我|我们|我想|这次我)?(?:建议|提议|希望|能否|可否|不妨|想给|想让)/u
const decline = /不(?:要|建议|打算|适合|想|需要|用|宜|能)|暂缓|无法|无需|别再|没必要|不予|已撤回/u
const drawing = /形象|外观|贴图|画面|图标|配色|动效|小图/u
const action = /工位|接线|工作台|按钮|动作|对照|联动|入口|快捷|改进|改造|工务|一键|工序/u

// A quoted tool name or the original design request can locate a suggestion.
// A suggestion by itself never counts as a tool call, a trial or an adoption.
export function staffSuggestions(items: WorkshopItem[], rows: SessionRow[], user?: string) {
  if (!user) {
    return items
  }
  const titles = new Map<string, string | null>()
  for (const item of items) {
    if (!item.report && !item.retired) {
      titles.set(item.title, titles.has(item.title) ? null : item.id)
    }
  }
  const proposals = new Map<string, StaffProposal>()
  for (const record of rows) {
    const { post, turn, answer } = record
    if (
      !answer ||
      turn.botId !== user ||
      turn.error ||
      turn.revoked ||
      post.automationRun ||
      (turn.outcome && turn.outcome !== 'success')
    ) {
      continue
    }
    const request = post.author.kind === 'owner' ? direct.exec(post.text)?.[1] : undefined
    for (const text of answer.split(/[。！？\n]+/u)) {
      const phrase = stripInlineMarkdown(text)
        .replace(/^[\s*#•-]+/u, '')
        .trim()
      if (
        !suggest.test(phrase) ||
        decline.test(phrase) ||
        (!drawing.test(phrase) && !action.test(phrase))
      ) {
        continue
      }
      const named = new Set(
        Array.from(phrase.matchAll(/「([^」\n]{1,160})」/gu), (m) => m[1]).filter((s) =>
          titles.has(s)
        )
      )
      if (request) {
        named.add(request)
      }
      const title = [...named][0]
      const id = named.size === 1 && title && titles.get(title)
      if (!id || (proposals.get(id)?.record.post.createdAt ?? -1) >= post.createdAt) {
        continue
      }
      proposals.set(id, {
        record,
        excerpt: phrase.length > 180 ? `${phrase.slice(0, 180)}…` : phrase,
        appearance: drawing.test(phrase)
      })
    }
  }
  return items.map((item) => {
    const proposal = proposals.get(item.id)
    return proposal ? { ...item, proposal } : item
  })
}
