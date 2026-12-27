import { marked } from 'marked'
import {
  getRuntimePathBasename,
  isRuntimePathAbsolute
} from '../../../../../shared/file-access/cross-platform-path'
import { routeNativeChatHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'

// Display only. Never turn a quoted path, title or basename into an opener.
export function receiptSummary(text: string) {
  if (!text.includes('[')) {
    return text
  }
  const links = new Map<string, { name: string; count: number }>()
  marked.walkTokens(marked.lexer(text, { silent: true }), (token) => {
    if (token.type !== 'link' && token.type !== 'image') {
      return
    }
    const route = routeNativeChatHref(token.href)
    if (route.kind !== 'file' || !route.pathText || !isRuntimePathAbsolute(route.pathText)) {
      return
    }
    const name = getRuntimePathBasename(route.pathText)
    if (name && token.raw.includes('](')) {
      links.set(token.raw, { name, count: (links.get(token.raw)?.count ?? 0) + 1 })
    }
  })
  let summary = text
  for (const [raw, { name, count }] of links) {
    // An identical literal in a code example makes replacement ambiguous.
    if (text.split(raw).length === count + 1) {
      summary = summary.replaceAll(raw, () => name)
    }
  }
  return summary
}
