import {
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  requestNativeChatMessageReveal
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import type { ReceiptTarget } from '../works/receipt-origin'

type Landing = {
  key: ReceiptTarget
  text?: string | null
  preview?: () => boolean
  valid: () => boolean
  cancel: () => void
}

// Progress and final replies can share a heading. Match the entire original message.
function firstAnswer(turn: HTMLElement, text: string, copy: (id: string) => string | null) {
  const source = text.trim().replaceAll('\r\n', '\n')
  const rows = turn.querySelectorAll<HTMLElement>('[data-native-chat-message-author="agent"]')
  for (const row of rows) {
    const body = row.querySelector<HTMLElement>('[data-native-chat-find-entry]')
    const id = body?.dataset.nativeChatFindEntry
    if (id && body?.textContent?.trim() && copy(id)?.trim().replaceAll('\r\n', '\n') === source) {
      return { row, id }
    }
  }
  return undefined
}

export function watchReceiptTurn(
  pane: HTMLElement,
  index: number,
  visit: Landing,
  scrollMessageToTop: (turn: HTMLElement) => void,
  copy?: (id: string) => string | null
) {
  const root = pane.closest('[data-native-chat-root]')
  if (!root || index < 0) {
    return undefined
  }
  const { key } = visit
  const operationId = CSS.escape(key.operationId)
  const botId = CSS.escape(key.botId)
  const selector = `[data-bot-group-window] > [data-index="${index}"] [data-group-turn="${operationId}"][data-group-bot="${botId}"]`
  let landed = false
  let release: number | undefined
  const locate = () => {
    if (landed) {
      return
    }
    const turns = pane.querySelectorAll<HTMLElement>(selector)
    const turn = turns[0]
    if (turns.length !== 1 || !turn.getClientRects().length) {
      return
    }
    if (!visit.valid()) {
      visit.cancel()
      return
    }
    const answer = visit.text && copy ? firstAnswer(turn, visit.text, copy) : undefined
    if (visit.text && !answer) {
      return
    }
    // withBotGroupTurnAnswer supplies a temporary row until the journal takes its place.
    const saved =
      answer?.id === `${key.operationId}:answer` || answer?.id === `${key.operationId}:reply`
    if (saved && visit.preview && !visit.preview()) {
      return
    }
    const rows = turn.querySelectorAll<HTMLElement>('[data-native-chat-message-id]')
    const target = answer?.row ?? turn
    const id = answer
      ? target.dataset.nativeChatMessageId
      : rows.length === 1 && rows[0].dataset.nativeChatMessageId
    const unique =
      id && root.querySelectorAll(`[data-native-chat-message-id="${CSS.escape(id)}"]`).length === 1
    landed = !saved
    if (
      !id ||
      !unique ||
      !requestNativeChatMessageReveal(turn, { messageId: id }, { probe: false })
    ) {
      scrollMessageToTop(target)
      target.setAttribute('data-native-chat-reply-landed', '')
      window.setTimeout(() => target.removeAttribute('data-native-chat-reply-landed'), 1500)
    }
    if (saved) {
      return
    }
    // Let TanStack receive the native scroll before releasing the extra row.
    release = window.requestAnimationFrame(() => {
      release = undefined
      visit.cancel()
    })
  }
  root.addEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, locate)
  locate()
  return () => {
    root.removeEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, locate)
    if (release !== undefined) {
      window.cancelAnimationFrame(release)
      // A new messages array can rebind this effect before the release frame.
      visit.cancel()
    }
  }
}
