// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Delivery } from '../../../../shared/yang-deliveries'
import DeliveryDesk from './DeliveryDesk'
import { Reveal } from './building/stations/editions'
import { TextProof } from './TextProof'

vi.mock('@/i18n/use-translate', () => ({ useIntlLocale: () => 'zh-CN' }))
vi.mock('@/lib/bot-group-list', () => ({
  useBotGroups: () => [
    { id: 'one', name: 'Shared', hostId: 'local', threads: [{ id: 'topic', title: 'Revisions' }] },
    { id: 'two', name: 'Shared', hostId: 'local' }
  ]
}))
vi.mock('@/store/actions', () => ({ appStoreActions: {} }))
vi.mock('./chat/inbox-store', () => ({
  useOfficeInbox: () => ({ deliveries: rows, deskLoaded: true }),
  updateDesk: (request: unknown) => requestDesk(request)
}))
vi.mock('./DeliveryUse', () => ({ DeliveryUse: () => null }))
vi.mock('./LegacyReview', () => ({ LegacyReview: () => null }))
vi.mock('./art/ArtProof', () => ({ ArtProof: () => null }))
vi.mock('./illustration', () => ({ GameArt: () => null }))
vi.mock('./building/preferences', () => ({
  useDeliveryTitles: () => null,
  openDeliveryNotice: vi.fn()
}))
vi.mock('./studio', () => ({ ChangeButton: () => null, ChangeMenu: () => null }))

const requestDesk = vi.fn()
function delivery(room: string, key: string): Delivery {
  return {
    id: `edition-${key}`,
    room,
    author: 'Author',
    filename: 'result.json',
    bytes: 2,
    person: 'designer',
    recorded: 1000,
    adopted: room === 'two' ? 2000 : null,
    operation: `op-${key}`,
    original: `/${room}/result.json`
  }
}
const rows = [
  delivery('topic', '00000001'),
  delivery('one', '00000002'),
  delivery('two', '00000003'),
  delivery('other', '00000004')
]
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  requestDesk.mockClear()
})

function desk(groupId?: string) {
  vi.stubGlobal('api', { yangDeliveries: {} })
  const view = render(<DeliveryDesk groupId={groupId} onProject={vi.fn()} onPerson={vi.fn()} />)
  const ids = () =>
    Array.from(view.container.querySelectorAll('[data-delivery-name]'), (el) =>
      el.getAttribute('data-delivery-name')
    )
  return { ...view, ids }
}

it('limits the initial cabinet to the project and its topics, then restores the filter after showing all', async () => {
  const { getByRole, ids } = desk('one')
  await act(async () => {})
  expect(ids()).toEqual(rows.slice(0, 2).map((r) => r.id))
  expect(getByRole('status').textContent).toContain('已收 2 份 · 用上了 0 份')
  fireEvent.click(getByRole('button', { name: '全部' }))
  expect(ids()).toEqual(rows.map((r) => r.id))
  expect(getByRole('status').textContent).toContain('已收 4 份 · 用上了 1 份')
  fireEvent.change(getByRole('textbox'), { target: { value: '/two/' } })
  expect(ids()).toEqual([rows[2].id])
  fireEvent.click(getByRole('button', { name: '本项目' }))
  expect(ids()).toEqual([])
})

it('keeps the lobby unfiltered even for a delivery without a current room', async () => {
  const { queryByRole, ids } = desk()
  await act(async () => {})
  expect(queryByRole('button', { name: '本项目' })).toBeNull()
  expect(ids()).toEqual(rows.map((r) => r.id))
})

it('distinguishes same-name, same-time editions and reveals the selected original', async () => {
  const { getAllByRole, getByRole } = render(
    <>
      {rows.map((row) => (
        <div key={row.id}>
          <Reveal row={row} />
          <TextProof row={row} />
        </div>
      ))}
    </>
  )
  for (const name of [/^读正文 result\.json/, /^定位留版 result\.json/]) {
    const labels = getAllByRole('button', { name }).map((button) =>
      button.getAttribute('aria-label')
    )
    expect(new Set(labels).size).toBe(rows.length)
  }
  await act(async () => {
    fireEvent.click(getByRole('button', { name: /^定位留版 .*00000003$/ }))
  })
  expect(requestDesk).toHaveBeenCalledExactlyOnceWith({ action: 'reveal', id: rows[2].id })
})
