import {
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  requestNativeChatMessageReveal
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import type { ReceiptTarget } from '../works/receipt-origin'

type Landing = {
  key: ReceiptTarget
  valid: () => boolean
  cancel: () => void
}

export function watchReceiptTurn(
  pane: HTMLElement,
  index: number,
  visit: Landing,
  scrollMessageToTop: (turn: HTMLElement) => void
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
    const rows = turn.querySelectorAll<HTMLElement>('[data-native-chat-message-id]')
    const id = rows.length === 1 && rows[0].dataset.nativeChatMessageId
    const unique =
      id && root.querySelectorAll(`[data-native-chat-message-id="${CSS.escape(id)}"]`).length === 1
    landed = true
    if (
      !id ||
      !unique ||
      !requestNativeChatMessageReveal(turn, { messageId: id }, { probe: false })
    ) {
      // Some turns contain several native fragments. Only scroll to the verified parent.
      scrollMessageToTop(turn)
      turn.setAttribute('data-native-chat-reply-landed', '')
      window.setTimeout(() => turn.removeAttribute('data-native-chat-reply-landed'), 1500)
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
