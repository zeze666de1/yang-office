// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { useReceiptRefresh } from './use-receipt-refresh'

const posted = {
  groupId: 'g',
  threadId: 't',
  sequence: 1,
  postId: 'root',
  sessionId: 'manager-seat',
  operationId: 'op',
  botId: 'manager'
}
const file: Delivery = {
  room: 't',
  id: 'edition',
  operation: 'op',
  original: 'report.md',
  filename: 'report.md',
  person: 'manager',
  author: '经理',
  recorded: 1,
  bytes: 20,
  adopted: null
}
const changed = (id: string) =>
  emitBotsChangedWindowEvent('local', { kinds: ['groups'], groupIds: [id] })
const flush = () =>
  act(() => {
    vi.runOnlyPendingTimers()
  })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('merges room changes on an open card and does not poll or respond to unrelated activity', () => {
  const read = vi.fn()
  const view = renderHook(() => useReceiptRefresh(posted, [], false, read))
  flush()
  changed('other')
  emitBotsChangedWindowEvent('local', { kinds: ['items'] })
  flush()
  expect(read).toHaveBeenCalledTimes(1)
  for (let i = 0; i < 4; i++) {
    changed('g')
  }
  flush()
  flush()
  expect(read).toHaveBeenCalledTimes(2)
  changed('g')
  view.unmount()
  flush()
  expect(read).toHaveBeenCalledTimes(2)
})

it('rechecks once after a busy operation and discards a pending read when the card goes away', () => {
  const read = vi.fn()
  const view = renderHook(
    ({ busy, open }) => useReceiptRefresh(open ? posted : undefined, [], busy, read),
    { initialProps: { busy: true, open: true } }
  )
  flush()
  changed('g')
  flush()
  expect(read).not.toHaveBeenCalled()
  view.rerender({ busy: false, open: true })
  expect(read).toHaveBeenCalledTimes(1)
  view.rerender({ busy: true, open: true })
  changed('g')
  flush()
  view.rerender({ busy: false, open: false })
  flush()
  expect(read).toHaveBeenCalledTimes(1)
})

it('picks up a late edition without repeatedly checking identical or other-topic lists', () => {
  const read = vi.fn()
  const initialProps: Delivery[] = []
  const view = renderHook((rows: Delivery[]) => useReceiptRefresh(posted, rows, false, read), {
    initialProps
  })
  flush()
  view.rerender([{ ...file, room: 'g' }])
  flush()
  expect(read).toHaveBeenCalledTimes(1)
  view.rerender([file])
  flush()
  view.rerender([{ ...file }])
  flush()
  expect(read).toHaveBeenCalledTimes(2)
})
