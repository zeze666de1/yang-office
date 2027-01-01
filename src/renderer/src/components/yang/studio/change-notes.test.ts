// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { workOrder } from '../works/model'
import { useChangeEdit, useChangeNotes } from './change-notes'

afterEach(cleanup)
const photo = { id: 'before', label: '原图.png' }
const extra = { id: 'after', label: '新参考.png' }
const order = workOrder.parse({
  id: 'chair',
  target: { id: 'seat', instanceId: 'seat', kindId: 'oak', kind: 'furniture', label: '椅子' },
  intent: 'repair',
  description: '改扶手',
  revision: 1,
  scope: 'part',
  attachments: [photo],
  history: [],
  receipts: [],
  status: 'sent',
  createdAt: 1,
  updatedAt: 1
})

function visit() {
  const cache = renderHook(useChangeNotes)
  return (row = order) =>
    renderHook(
      (current) =>
        useChangeEdit(
          cache.result.current,
          { target: row.target, orderId: row.id },
          row.target,
          [current],
          false
        ),
      { initialProps: row }
    )
}

it('keeps changes across a receipt visit, including image removal, until explicitly cleared', () => {
  const open = visit()
  const editor = open()
  const selection = { frame: 3, mark: { x: 24, y: 16, width: 30, height: 40 } }
  act(() => {
    const fields = editor.result.current.fields
    fields.write('扶手再低一点')
    fields.setScope('whole')
    fields.select(selection)
    fields.attach([extra])
  })
  act(() => {
    expect(editor.result.current.keep()).toBe(true)
  })
  editor.unmount()
  const back = open()
  expect(back.result.current.fields).toMatchObject({
    message: '扶手再低一点',
    scope: 'whole',
    selection,
    items: [extra]
  })
  expect(order.attachments).toEqual([photo])
  act(() => back.result.current.clear())
  back.unmount()
  expect(open().result.current.fields).toMatchObject({ message: '', items: [photo] })
})

it('separates orders, revisions and company visits and refuses to replace a newer order', () => {
  const open = visit()
  const editor = open()
  const next = { ...order, revision: 2 }
  act(() => editor.result.current.fields.write('仅第一版'))
  act(() => {
    expect(editor.result.current.keep()).toBe(true)
  })
  expect(open({ ...order, id: 'other' }).result.current.fields.message).toBe('')
  expect(open(next).result.current.fields.message).toBe('')
  expect(visit()().result.current.fields.message).toBe('')
  editor.rerender(next)
  expect(editor.result.current.keep()).toBe(false)
  expect(editor.result.current.fields.message).toBe('仅第一版')
})
