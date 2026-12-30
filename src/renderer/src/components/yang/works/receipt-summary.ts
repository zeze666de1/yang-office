import { marked, type Token } from 'marked'
import {
  getRuntimePathBasename,
  isRuntimePathAbsolute
} from '../../../../../shared/file-access/cross-platform-path'
import { routeNativeChatHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'

// The original stays searchable. Only join prose across emphasis, not across code or links.
function paragraphPreview(tokens: Token[]) {
  let result = ''
  let prose = ''
  const flush = () => {
    result += prose.replace(/([。！？!?])[ \t]*（推理模型[：:][ \t]*[\w.-]+[ \t]*）(?=\s|$)/g, '$1')
    prose = ''
  }
  for (const token of tokens) {
    if (token.type === 'text') {
      prose += token.raw
    } else if (token.type === 'strong' && token.tokens?.every((part) => part.type === 'text')) {
      prose += token.text
    } else {
      flush()
      result += token.raw
    }
  }
  flush()
  return result
}

// Display only. Never turn a quoted path, title or basename into an opener.
export function receiptSummary(text: string) {
  const preview = text.includes('**') || text.includes('（推理模型')
  if (!preview && !text.includes('[')) {
    return text
  }
  const blocks = marked.lexer(text, { silent: true })
  const links = new Map<string, { name: string; count: number }>()
  marked.walkTokens(blocks, (token) => {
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
  if (preview && blocks.map((block) => block.raw).join('') === text.replaceAll('\r\n', '\n')) {
    summary = blocks
      .map((block) =>
        block.type === 'paragraph' && block.tokens && block.raw.startsWith(block.text)
          ? paragraphPreview(block.tokens) + block.raw.slice(block.text.length)
          : block.raw
      )
      .join('')
    if (text.includes('\r\n')) {
      const breaks = text.matchAll(/\r?\n/g)
      summary = summary.replace(/\n/g, () => breaks.next().value?.[0] ?? '\n')
    }
  }
  for (const [raw, { name, count }] of links) {
    // An identical literal in a code example makes replacement ambiguous.
    if (text.split(raw).length === count + 1) {
      summary = summary.replaceAll(raw, () => name)
    }
  }
  return summary
}
