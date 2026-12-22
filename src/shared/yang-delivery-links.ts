import { marked } from 'marked'
import { routeNativeChatHref } from './native-chat/file-access/native-chat-href-routing'
import { botGroupTurnReplyText, type BotGroupTurn } from './bots/bot-group'

type Answer = Pick<BotGroupTurn, 'reply' | 'answer' | 'revoked'>
const linkCache = new WeakMap<Answer, { href: string; path: string }[]>()

// Only explicit file links from the recorded answer. Code examples and web URLs are not deliveries.
export function deliveryLinks(turn: Answer) {
  if (turn.revoked) {
    return []
  }
  const cached = linkCache.get(turn)
  if (cached) {
    return cached
  }
  const text = botGroupTurnReplyText(turn.reply, turn.answer)
  const links = new Map<string, string>()
  if (text) {
    marked.walkTokens(marked.lexer(text, { silent: true }), (token) => {
      if (token.type !== 'link' && token.type !== 'image') {
        return
      }
      const route = routeNativeChatHref(token.href)
      if (route.kind === 'file' && route.pathText && !links.has(token.href)) {
        links.set(token.href, route.pathText)
      }
    })
  }
  const result = [...links].map(([href, path]) => ({ href, path }))
  linkCache.set(turn, result)
  return result
}
