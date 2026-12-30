// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  announceNativeChatMessagesChanged,
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  useNativeChatMessageRevealAnswer
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import { ImageVisibilityObserver } from '@/components/native-chat/media/images/native-chat-image-visibility-observer.test-fixture'
import { useReceiptVisit, visitReceipt } from '../works/receipt-visit'
import { watchReceiptTurn } from './receipt-landing'

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ activeOrcaProfileId: 'local' }) } }))
vi.mock('@/lib/bot-group-catalog-snapshot', () => ({
  readBotGroupsOnHost: () => [{ id: 'g', threads: [{ id: 't' }] }]
}))
vi.mock('../company/directory-store', () => ({ verifiedDirectory: () => ({}) }))
vi.mock('../works/orders', () => ({ requireCurrent: vi.fn() }))
vi.mock('../works/receipt-origin', () => ({ canReadReceipt: () => true }))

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
  vi.unstubAllGlobals()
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

function receipt(active?: ReturnType<typeof useReceiptVisit>) {
  const { pane, visit, scroll, stop, mount } = setup()
  stop?.()
  const turn = mount()
  const text = '**Ready.**\n\nOriginal file.'
  const words = new Map<string, string>()
  const add = (id: string, value: string) => {
    const row = turn.appendChild(document.createElement('div'))
    row.dataset.nativeChatMessageId = id
    row.dataset.nativeChatMessageAuthor = 'agent'
    const body = row.appendChild(document.createElement('div'))
    body.dataset.nativeChatFindEntry = id
    body.textContent = value.replaceAll('**', '')
    words.set(id, value)
    return row
  }
  const seen = new Set<string>()
  const preview = (id: string) => {
    const first = !seen.has(id)
    seen.add(id)
    return first
  }
  const copy = (id: string) => words.get(id) ?? null
  const close = watchReceiptTurn(pane, 3, active ?? { ...visit, text, preview }, scroll, copy)
  return { pane, visit, scroll, close, add, turn, copy }
}

it('follows saved prose to the first original answer after the native journal replaces it', () => {
  const { pane, visit, scroll, close, add, turn } = receipt()
  const input = pane.appendChild(document.createElement('textarea'))
  input.focus()
  const saved = add('make:reply', '**Ready.**\n\nOriginal file.')
  announceNativeChatMessagesChanged(pane)
  announceNativeChatMessagesChanged(pane)
  expect(scroll.mock.calls).toEqual([[saved]])
  expect(visit.cancel).not.toHaveBeenCalled()
  saved.remove()
  const progress = add('progress', '**Ready.**\n\nChecking the source.')
  announceNativeChatMessagesChanged(pane)
  const first = add('journal', '**Ready.**\n\nOriginal file.')
  add('make:answer', 'Received.')
  announceNativeChatMessagesChanged(pane)
  announceNativeChatMessagesChanged(pane)
  expect(scroll.mock.calls).toEqual([[saved], [first]])
  expect(turn.contains(progress)).toBe(true)
  expect(document.activeElement).toBe(input)
  close?.()
})

it('keeps the original reply in view across late row measurements until the reader scrolls', () => {
  vi.stubGlobal('IntersectionObserver', ImageVisibilityObserver)
  const text = '**Ready.**\n\nOriginal file.'
  visitReceipt(
    {
      id: 'ticket',
      revision: 1,
      intent: 'repair',
      status: 'restored',
      target: { kind: 'room', id: 'office', label: 'Office' },
      description: 'Chair',
      scope: 'part',
      receipts: [],
      attachments: [],
      history: [],
      createdAt: 1,
      updatedAt: 2
    },
    { companyId: 'local', key, title: 'Report', text },
    vi.fn()
  )
  const view = renderHook(useReceiptVisit)
  const active = view.result.current
  if (!active) {
    throw new Error('Receipt visit missing')
  }
  const { pane, scroll, add, close, copy } = receipt(active)
  const input = pane.appendChild(document.createElement('textarea'))
  input.focus()
  const saved = add('make:reply', text)
  announceNativeChatMessagesChanged(pane)
  saved.remove()
  const progress = add('progress', '**Ready.**\n\nChecking the source.')
  const reply = add('journal', text)
  add('make:answer', 'Received.')
  announceNativeChatMessagesChanged(pane)
  expect(scroll.mock.calls).toEqual([[saved], [reply]])
  const observer = ImageVisibilityObserver.current
  const body = reply.firstElementChild
  if (!body) {
    throw new Error('Reply body missing')
  }
  vi.spyOn(pane, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 400, 300))
  const box = vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 102, 400, 95))
  observer?.emit(body, true)
  expect(scroll).toHaveBeenCalledTimes(2)
  box.mockReturnValue(new DOMRect(0, -370, 400, 95))
  observer?.emit(body, false)
  expect(scroll.mock.calls).toEqual([[saved], [reply], [reply]])
  expect(observer.observe).toHaveBeenCalledWith(body)
  expect(progress.isConnected).toBe(true)
  expect(document.activeElement).toBe(input)
  close?.()
  expect(observer.disconnect).toHaveBeenCalledTimes(1)
  const stop = watchReceiptTurn(pane, 3, active, scroll, copy)
  const refreshed = ImageVisibilityObserver.current
  expect(refreshed.observe).toHaveBeenCalledWith(body)
  expect(scroll).toHaveBeenCalledTimes(3)
  act(() => {
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
  })
  expect(view.result.current).toBeUndefined()
  refreshed.emit(body, false)
  expect(scroll).toHaveBeenCalledTimes(3)
  stop?.()
  expect(refreshed.disconnect).toHaveBeenCalledTimes(1)
  view.unmount()
})

it('leaves a cancelled saved answer alone when its journal arrives', () => {
  const { pane, visit, scroll, close, add } = receipt()
  const saved = add('make:answer', '**Ready.**\n\nOriginal file.')
  announceNativeChatMessagesChanged(pane)
  visit.valid.mockReturnValue(false)
  saved.remove()
  add('journal', '**Ready.**\n\nOriginal file.')
  announceNativeChatMessagesChanged(pane)
  expect(scroll.mock.calls).toEqual([[saved]])
  close?.()
})

it('uses the native reveal for the answer only, without moving composer focus', () => {
  const { pane, scroll, close, add } = receipt()
  const input = pane.appendChild(document.createElement('textarea'))
  input.focus()
  const reveal = vi.fn(({ messageId }: { messageId: string }) => messageId)
  const view = renderHook(() => useNativeChatMessageRevealAnswer({ current: pane }, reveal))
  add('note', 'Working on it.')
  const reply = add('first', '**Ready.**\n\nOriginal file.')
  add('later', 'Received.')
  announceNativeChatMessagesChanged(pane)
  expect(reveal).toHaveBeenCalledExactlyOnceWith({ messageId: 'first' }, false)
  expect(reply.hasAttribute('data-native-chat-reply-landed')).toBe(true)
  expect(scroll).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(input)
  close?.()
  view.unmount()
})
