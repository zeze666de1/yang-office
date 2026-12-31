import { marked, type Token, type Tokens } from 'marked'
import {
  getRuntimePathBasename,
  isRuntimePathAbsolute
} from '../../../../../shared/file-access/cross-platform-path'
import { routeNativeChatHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'

const proseSuffix = /([。！？!?])[ \t]*（推理模型[：:][ \t]*[\w.-]+[ \t]*）(?=\s|$)/g

// The original stays searchable. Only join prose across emphasis, not across code or links.
function paragraphPreview(tokens: Token[]) {
  let result = ''
  let prose = ''
  const flush = () => {
    result += prose.replace(proseSuffix, '$1')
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

type Preview = (text: string, tokens: Token[]) => string

// Keep the original list markers and whitespace. Only render a terminal prose block
// that can be located verbatim; never flatten quotes, code or nested containers.
function listPreview(text: string, entries: Tokens.ListItem[], render: Preview) {
  const raw = entries.map((item) => item.raw).join('')
  if (!text.startsWith(raw)) {
    return text
  }
  const items = entries.map((item) => {
    const body = item.tokens.at(-1)
    if (
      (body?.type !== 'text' && body?.type !== 'paragraph') ||
      !body.tokens ||
      !body.text.includes('（推理模型') ||
      !body.text.trimEnd().endsWith('）')
    ) {
      return item.raw
    }
    const start = item.raw.lastIndexOf(body.text)
    const end = start + body.text.length
    if (start === -1 || item.raw.slice(end).trim()) {
      return item.raw
    }
    return item.raw.slice(0, start) + render(body.text, body.tokens) + item.raw.slice(end)
  })
  return items.join('') + text.slice(raw.length)
}

function previewBlocks(text: string, blocks: Token[], render: Preview) {
  let summary = text
  if (blocks.map((block) => block.raw).join('') === text.replaceAll('\r\n', '\n')) {
    summary = blocks
      .map((block) => {
        if (block.type === 'list' && block.raw.includes('（推理模型')) {
          return listPreview(block.raw, block.items, render)
        }
        return block.type === 'paragraph' && block.tokens && block.raw.startsWith(block.text)
          ? render(block.text, block.tokens) + block.raw.slice(block.text.length)
          : block.raw
      })
      .join('')
    if (text.includes('\r\n')) {
      const breaks = text.matchAll(/\r?\n/g)
      summary = summary.replace(/\n/g, () => breaks.next().value?.[0] ?? '\n')
    }
  }
  return summary
}

// Keep Markdown intact in the project room. Only the last prose token of a paragraph
// can carry a footer, sometimes immediately after a closing emphasis delimiter.
export function projectAnswerMarkdown(
  text: string,
  reveal?: (footer: string, prose: string) => boolean
) {
  if (!text.includes('（推理模型')) {
    return text
  }
  return previewBlocks(text, marked.lexer(text, { silent: true }), (paragraph, tokens) => {
    const last = tokens.at(-1)
    if (
      last?.type !== 'text' ||
      !last.raw ||
      !paragraph.endsWith(last.raw) ||
      tokens.some((token) => token.type === 'html')
    ) {
      return paragraph
    }
    const previous = tokens.at(-2)
    const leading =
      previous?.type === 'strong' && previous.tokens?.every((part) => part.type === 'text')
        ? previous.text.slice(-1)
        : ''
    const tail = leading + last.raw
    const end = tail.trimEnd().length
    const clean = tail.replace(proseSuffix, (match: string, stop: string, offset: number) =>
      offset + match.length === end &&
      !reveal?.(match.slice(stop.length), paragraphPreview(tokens).trimEnd())
        ? stop
        : match
    )
    return paragraph.slice(0, -last.raw.length) + clean.slice(leading.length)
  })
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
  let summary = preview
    ? previewBlocks(text, blocks, (_, tokens) => paragraphPreview(tokens))
    : text
  for (const [raw, { name, count }] of links) {
    // An identical literal in a code example makes replacement ambiguous.
    if (text.split(raw).length === count + 1) {
      summary = summary.replaceAll(raw, () => name)
    }
  }
  return summary
}
