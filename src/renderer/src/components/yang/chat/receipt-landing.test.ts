// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import {
  announceNativeChatMessagesChanged,
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import { watchReceiptTurn } from './receipt-landing'

const key = {
  groupId: 'g',
  threadId: 't',
  id: 'mail-14',
  sequence: 14,
  botId: 'producer',
  operationId: 'make',
  sessionId: 'session'
}

function setup() {
  const root = document.createElement('div')
  root.setAttribute('data-native-chat-root', '')
  const pane = root.appendChild(document.createElement('div'))
  const list = pane.appendChild(document.createElement('div'))
  list.setAttribute('data-bot-group-window', '')
  const row = list.appendChild(document.createElement('div'))
  row.dataset.index = '3'
  document.body.appendChild(root)
  const visit = { key, valid: vi.fn(() => true), cancel: vi.fn() }
  const scroll = vi.fn()
  const stop = watchReceiptTurn(pane, 3, visit, scroll)
  const mount = () => {
    const turn = row.appendChild(document.createElement('section'))
    turn.dataset.groupTurn = key.operationId
    turn.dataset.groupBot = key.botId
    Object.defineProperty(turn, 'getClientRects', { value: () => [new DOMRect(1, 2, 40, 90)] })
    return turn
  }
  return { root, pane, row, visit, scroll, stop, mount }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('waits for a late turn on its own root and lands once without a fake pane event', () => {
  const { pane, mount, scroll, stop } = setup()
  const turn = mount()
  pane.dispatchEvent(new Event(NATIVE_CHAT_MESSAGES_CHANGED_EVENT))
  expect(scroll).not.toHaveBeenCalled()
  announceNativeChatMessagesChanged(pane)
  announceNativeChatMessagesChanged(pane)
  expect(scroll).toHaveBeenCalledTimes(1)
  expect(scroll).toHaveBeenCalledWith(turn)
  stop?.()
})

it('removes the listener even if the target had not mounted when the view closed', () => {
  const { pane, mount, scroll, stop, visit } = setup()
  stop?.()
  mount()
  announceNativeChatMessagesChanged(pane)
  expect(visit.valid).not.toHaveBeenCalled()
  expect(scroll).not.toHaveBeenCalled()
})

it('consumes the same visit once when rows refresh before the release frame', () => {
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(73)
  const clear = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  const { pane, mount, scroll, stop, visit } = setup()
  visit.cancel.mockImplementation(() => {
    visit.valid.mockReturnValue(false)
  })
  mount()
  announceNativeChatMessagesChanged(pane)
  expect(frame).toHaveBeenCalledTimes(1)
  expect(visit.cancel).not.toHaveBeenCalled()
  stop?.()
  expect(clear).toHaveBeenCalledWith(73)
  expect(visit.cancel).toHaveBeenCalledTimes(1)
  const again = watchReceiptTurn(pane, 3, visit, scroll)
  announceNativeChatMessagesChanged(pane)
  expect(scroll).toHaveBeenCalledTimes(1)
  again?.()

  // A subsequent deliberate click on this same receipt is a separate visit.
  const fresh = { key, valid: () => true, cancel: vi.fn() }
  const next = watchReceiptTurn(pane, 3, fresh, scroll)
  expect(scroll).toHaveBeenCalledTimes(2)
  expect(fresh.cancel).not.toHaveBeenCalled()
  next?.()
})

it('keeps an unlanded visit alive across a pre-mount refresh', () => {
  const { pane, mount, scroll, stop, visit } = setup()
  stop?.()
  expect(visit.cancel).not.toHaveBeenCalled()
  const next = watchReceiptTurn(pane, 3, visit, scroll)
  mount()
  announceNativeChatMessagesChanged(pane)
  expect(scroll).toHaveBeenCalledTimes(1)
  next?.()
})

it('does not reveal a different author, an ambiguous target or a stale visit', () => {
  const { pane, mount, scroll, stop, visit } = setup()
  const turn = mount()
  turn.dataset.groupBot = 'someone-else'
  announceNativeChatMessagesChanged(pane)
  turn.dataset.groupBot = key.botId
  const other = mount()
  announceNativeChatMessagesChanged(pane)
  expect(scroll).not.toHaveBeenCalled()
  other.remove()
  visit.valid.mockReturnValue(false)
  announceNativeChatMessagesChanged(pane)
  expect(visit.cancel).toHaveBeenCalledTimes(1)
  expect(scroll).not.toHaveBeenCalled()
  stop?.()
})
