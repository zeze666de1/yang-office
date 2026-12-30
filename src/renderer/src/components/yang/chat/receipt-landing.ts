import {
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  requestNativeChatMessageReveal
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import { ALIGN_ARRIVED_PX } from '@/components/native-chat/viewport/virtualization/use-native-chat-viewport-align'
import type { ReceiptTarget } from '../works/receipt-origin'

type Landing = {
  key: ReceiptTarget
  text?: string | null
  preview?: (messageId: string) => boolean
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
      return { row, id, body }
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
  let held: HTMLElement | undefined
  let observer: IntersectionObserver | undefined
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
    const text = visit.text
    const answer = text && copy ? firstAnswer(turn, text, copy) : undefined
    if (text && !answer) {
      return
    }
    // Earlier rows can still change height after the journal lands. Keep the existing
    // revealIndex pin only for this visit. Reader input cancels it in visitReceipt.
    if (answer && text && copy && typeof IntersectionObserver === 'function') {
      const { body, row } = answer
      if (held === body) {
        return
      }
      held = body
      observer?.disconnect()
      observer = new IntersectionObserver(
        () => {
          if (held !== body || !pane.contains(body) || !visit.valid()) {
            return
          }
          const targets = pane.querySelectorAll(selector)
          if (
            targets.length !== 1 ||
            targets[0] !== turn ||
            firstAnswer(turn, text, copy)?.body !== body
          ) {
            return
          }
          const box = body.getBoundingClientRect()
          const view = pane.getBoundingClientRect()
          const above = box.top < view.top - ALIGN_ARRIVED_PX
          const below =
            box.bottom > view.bottom + ALIGN_ARRIVED_PX && box.top > view.top + ALIGN_ARRIVED_PX
          if (box.height && view.height && (above || below)) {
            scrollMessageToTop(row)
          }
        },
        { root: pane, rootMargin: `${ALIGN_ARRIVED_PX}px 0px`, threshold: [0, 1] }
      )
      observer.observe(body)
    }
    // withBotGroupTurnAnswer supplies a temporary row until the journal takes its place.
    const saved =
      answer?.id === `${key.operationId}:answer` || answer?.id === `${key.operationId}:reply`
    if (answer && visit.preview?.(answer.id) === false) {
      return
    }
    const rows = turn.querySelectorAll<HTMLElement>('[data-native-chat-message-id]')
    const target = answer?.row ?? turn
    const id = answer
      ? target.dataset.nativeChatMessageId
      : rows.length === 1 && rows[0].dataset.nativeChatMessageId
    const unique =
      id && root.querySelectorAll(`[data-native-chat-message-id="${CSS.escape(id)}"]`).length === 1
    landed = !saved && !observer
    if (
      !id ||
      !unique ||
      !requestNativeChatMessageReveal(turn, { messageId: id }, { probe: false })
    ) {
      scrollMessageToTop(target)
      target.setAttribute('data-native-chat-reply-landed', '')
      window.setTimeout(() => target.removeAttribute('data-native-chat-reply-landed'), 1500)
    }
    if (!landed) {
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
    held = undefined
    observer?.disconnect()
    root.removeEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, locate)
    if (release !== undefined) {
      window.cancelAnimationFrame(release)
      // A new messages array can rebind this effect before the release frame.
      visit.cancel()
    }
  }
}
