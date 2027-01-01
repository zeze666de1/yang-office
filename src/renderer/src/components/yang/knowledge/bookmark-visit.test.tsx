// @vitest-environment happy-dom
import { useRef, useState } from 'react'
import { useDeskEscape } from '../building/route'
import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { subscribeOverlayCloses } from '@/lib/overlay-interaction/overlay-focus-ownership'
import { emptyDirectory } from '../../../../../shared/yang-company/directory'
import type {
  KnowledgeBookmark,
  KnowledgeReply,
  KnowledgeSource
} from '../../../../../shared/yang-knowledge'
import type { Company } from '../company/roster'
import type { Destination, Navigate } from '../building/places'
import { useArchive } from '../building/stations/Archive'
import KnowledgePanel from './index'
import { request } from './request'

vi.mock('./request', () => ({ request: vi.fn() }))
vi.mock('@/store/use-app-store-keys', () => ({ useAppStoreKey: () => profile }))
vi.mock('../company/roster', () => ({ useCompany: () => company }))
vi.mock('@/lib/clipboard/copy-clipboard-text', () => ({}))
vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, label: string) => label
}))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ activeOrcaProfileId: profile }) } }))
vi.mock('sonner', () => ({ toast: { info: vi.fn() } }))
vi.mock('./manager', () => ({ Manager: () => null }))
vi.mock('./Memory', () => ({ PersonalMemory: () => null }))
vi.mock('./Automatic', () => ({ Automatic: () => null }))
vi.mock('./WriteBack', () => ({}))
vi.mock('./context', () => ({ preference: () => ({ ids: [] }) }))

const company: Company = {
  state: 'ready',
  groupsLoaded: true,
  directory: emptyDirectory(),
  problem: undefined,
  people: [],
  bots: [],
  groups: [
    {
      id: 'group',
      name: '甲组',
      hostId: 'local',
      revision: 1,
      folder: 'room',
      folderWorkspaceId: 'w',
      createdAt: 1,
      members: [
        { botId: 'a', sessionId: 'one' },
        { botId: 'b', sessionId: 'two' }
      ],
      threads: [{ id: 'topic', createdAt: 2, members: [{ botId: 'a', sessionId: 'three' }] }],
      replyMode: { kind: 'all' }
    }
  ]
}
const marks: KnowledgeBookmark[] = ['left', 'right'].map((sourceId, i) => ({
  id: `book-${i}`,
  sourceId,
  title: '同名做法',
  reference: 'one',
  shared: false
}))
const sources: KnowledgeSource[] = marks.map((m, i) => ({
  id: m.sourceId,
  name: i ? '乙库' : '甲库',
  kind: 'federated',
  writable: false
}))
const target = { personId: 'a', projectId: 'group' }
const identity = { profile: 'sample', id: 'book-1', sourceId: 'right' }
const arriving = { ...target, bookmark: identity }
const reopen = () =>
  vi.mocked(request).mock.calls.flatMap(([r]) => (r.action === 'reopen' ? [r] : []))
let profile: string
let listed: KnowledgeBookmark[]
let catalogs: KnowledgeSource[]
let read: (id: string) => Promise<KnowledgeReply>

beforeEach(() => {
  profile = 'sample'
  listed = marks
  catalogs = sources
  read = async (id) => ({ action: 'read', text: `原件 ${id}` })
  vi.mocked(request)
    .mockReset()
    .mockImplementation(async (r): Promise<KnowledgeReply> => {
      if (r.action === 'list') {
        return { action: 'list', sources: catalogs }
      }
      if (r.action === 'bookmarks') {
        return { action: 'bookmarks', items: listed }
      }
      if (r.action === 'reopen') {
        return read(r.id)
      }
      throw new Error(`Unexpected ${r.action}`)
    })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it.each(['left', 'right'])(
  'opens only the selected private spine and its exact source %s',
  async (sourceId) => {
    const go = vi.fn<Navigate>()
    const host = renderHook(() => useArchive(true, company, 'a', 'group', [], go))
    await waitFor(() => expect(host.result.current.items).toHaveLength(2))
    const labels = host.result.current.items.map((b) => b.label)
    expect(labels[0]).toContain('乙库')
    expect(labels[1]).toContain('甲库')
    expect(labels.join('')).not.toContain('同名做法')
    expect(reopen()).toHaveLength(0)
    const m = marks.find((x) => x.sourceId === sourceId)!
    act(() => {
      host.result.current.open(`archive/mark/${m.id}`)
    })
    const book = render(host.result.current.dialog)
    await book.findByText(`原件 ${m.id}`)
    fireEvent.click(book.getByText('翻档案'))
    const dest = go.mock.calls[0]?.[1]
    expect(go).toHaveBeenCalledWith('knowledge', {
      ...target,
      bookmark: { profile, id: m.id, sourceId, taskId: undefined }
    })
    book.unmount()
    host.unmount()
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    const view = render(<KnowledgePanel {...dest} />)
    const opened = await view.findByText(`原件 ${m.id}`)
    expect(scroll.mock.contexts).toContain(opened)
    const exact = { ...target, action: 'reopen', id: m.id, sourceId, taskId: undefined }
    expect(reopen()).toStrictEqual([exact, exact])
    fireEvent.click(view.getByText('收起'))
    expect(view.queryByText(`原件 ${m.id}`)).toBeNull()
    fireEvent.click(view.getByText('刷新来源'))
    await view.findAllByText('回原库核对')
    expect(reopen()).toHaveLength(2)
  }
)

function Shelf() {
  const archive = useArchive(true, company, 'a', 'group', [], vi.fn())
  return (
    <>
      {archive.items.map(({ id, label }) => (
        <button type="button" key={id} data-spot={id} onClick={() => archive.open(id)}>
          {label}
        </button>
      ))}
      {archive.dialog}
    </>
  )
}

it.each(['keyboard', 'pointer', 'removed', 'browse', 'inert', 'elsewhere'])(
  'returns only to the original keyboard spine after a book closes (%s)',
  async (mode) => {
    const view = render(<Shelf />)
    const spine = await view.findByRole('button', { name: /乙库/ })
    spine.focus()
    // happy-dom has no browser input modality. Keep the real dialog and close lifecycle.
    const matches = spine.matches.bind(spine)
    vi.spyOn(spine, 'matches').mockImplementation((selector) =>
      selector === ':focus-visible' ? mode !== 'pointer' : matches(selector)
    )
    fireEvent.click(spine, { detail: mode === 'pointer' ? 1 : 0 })
    await view.findByText('原件 book-1')
    const focus = vi.spyOn(spine, 'focus')
    const closed = vi.fn()
    const off = subscribeOverlayCloses(closed)
    try {
      if (mode === 'removed') {
        listed = marks.slice(0, 1)
        fireEvent.focus(window)
      } else if (mode === 'browse') {
        fireEvent.click(view.getByText('翻档案'))
      } else {
        if (mode === 'inert') {
          spine.setAttribute('inert', '')
        }
        fireEvent.keyDown(document, { key: 'Escape' })
        if (mode === 'elsewhere') {
          view.container.tabIndex = -1
          view.container.focus()
        }
      }
      await waitFor(() => expect(closed).toHaveBeenCalled())
      if (mode === 'keyboard') {
        expect(focus).toHaveBeenCalledWith({ preventScroll: true })
        expect(document.activeElement).toBe(spine)
      } else {
        expect(focus).not.toHaveBeenCalled()
        if (mode === 'elsewhere') {
          expect(document.activeElement).toBe(view.container)
        }
        expect(document.activeElement).not.toBe(view.getByRole('button', { name: /甲库/ }))
      }
      if (mode === 'removed') {
        expect(spine.isConnected).toBe(false)
      }
      expect(reopen()).toHaveLength(1)
    } finally {
      off()
    }
  }
)

it('numbers private books when even the source labels match, without reading either body', async () => {
  catalogs = sources.map((s) => ({ ...s, name: '同名来源' }))
  const host = renderHook(() => useArchive(true, company, 'a', 'group', [], vi.fn()))
  await waitFor(() => expect(host.result.current.items).toHaveLength(2))
  const labels = host.result.current.items.map((b) => b.label)
  expect(new Set(labels).size).toBe(2)
  expect(labels.join('')).not.toContain('同名做法')
  expect(reopen()).toEqual([])
})

it('does not follow the previous company or fall back to a peer outside the room', async () => {
  const view = render(<KnowledgePanel {...target} bookmark={{ ...identity, profile: 'other' }} />)
  await view.findAllByText('回原库核对')
  view.rerender(<KnowledgePanel {...arriving} personId="outside" />)
  await view.findByText(/请核对组织目录/)
  expect(reopen()).toEqual([])
})

it('opens the exact second original on arrival and never after a refresh', async () => {
  const view = render(<KnowledgePanel {...arriving} />)
  await view.findAllByText('同名做法')
  expect(reopen()).toHaveLength(1)
  await view.findByText('原件 book-1')
  fireEvent.click(view.getByText('刷新来源'))
  await view.findAllByText('回原库核对')
  expect(view.queryByText('原件 book-1')).toBeNull()
  expect(reopen()).toHaveLength(1)
})

it('keeps ordinary navigation manual and allows checking the second source', async () => {
  const view = render(<KnowledgePanel {...target} />)
  const buttons = await view.findAllByText('回原库核对')
  expect(reopen()).toEqual([])
  fireEvent.click(buttons[1]!)
  await view.findByText('原件 book-1')
  expect(reopen()).toEqual([
    { ...target, taskId: undefined, action: 'reopen', sourceId: 'right', id: 'book-1' }
  ])
})

it.each(['missing', 'wrong source', 'wrong topic', 'no sources', 'retired source'])(
  'does not substitute a namesake after %s',
  async (kind) => {
    if (kind === 'missing') {
      listed = []
    }
    if (kind === 'wrong source') {
      listed = marks.map((m) => ({ ...m, sourceId: 'left' }))
    }
    if (kind === 'wrong topic') {
      listed = marks.map((m) => ({ ...m, taskId: 'other' }))
    }
    if (kind === 'no sources') {
      catalogs = []
    }
    if (kind === 'retired source') {
      catalogs = sources.slice(0, 1)
    }
    const view = render(<KnowledgePanel {...arriving} />)
    expect((await view.findByRole('alert')).textContent).toMatch(/书签|書籤|bookmark/i)
    expect(reopen()).toEqual([])
  }
)

it.each(['denied', 'expired', 'unavailable'] as const)(
  'leaves the other bookmark available on %s',
  async (reason) => {
    read = async (id) =>
      id === 'book-1' ? { action: 'error', reason } : { action: 'read', text: '左库原件' }
    const view = render(<KnowledgePanel {...arriving} />)
    expect((await view.findByRole('alert')).textContent).toContain('原版')
    expect(reopen()).toHaveLength(1)
    fireEvent.click(view.getAllByText('回原库核对')[0]!)
    await view.findByText('左库原件')
  }
)

it('keeps the topic and the parent project distinct', async () => {
  listed = marks.map((m) => ({ ...m, taskId: 'topic' }))
  const view = render(
    <KnowledgePanel {...target} projectId="topic" bookmark={{ ...identity, taskId: 'topic' }} />
  )
  await view.findByText('原件 book-1')
  expect(reopen()).toEqual([
    { ...target, taskId: 'topic', action: 'reopen', sourceId: 'right', id: 'book-1' }
  ])
})

it.each(['person', 'topic', 'company', 'close'])(
  'discards an in-flight answer after changing %s',
  async (which) => {
    const slow = Promise.withResolvers<KnowledgeReply>()
    read = () => slow.promise
    const view = render(<KnowledgePanel {...arriving} />)
    await waitFor(() => expect(reopen()).toHaveLength(1))
    if (which === 'company') {
      profile = 'other'
    }
    if (which === 'close') {
      view.unmount()
    } else {
      view.rerender(
        <KnowledgePanel
          {...arriving}
          personId={which === 'person' ? 'b' : 'a'}
          projectId={which === 'topic' ? 'topic' : 'group'}
        />
      )
      await view.findAllByText('回原库核对')
    }
    await act(async () => {
      slow.resolve({ action: 'read', text: '旧页回执' })
    })
    profile = 'sample'
    const current = which === 'close' ? render(<KnowledgePanel {...target} />) : view
    if (which !== 'close') {
      current.rerender(<KnowledgePanel {...arriving} />)
    }
    await current.findAllByText('回原库核对')
    expect(current.queryByText('旧页回执')).toBeNull()
    expect(reopen()).toHaveLength(1)
  }
)

const archiveSpots = { book: 'piece/dept%2Fkm#book-5', shelf: 'piece/dept%2Fkm#bookshelf-11' }

function ArchiveRoom({ remember, go }: { remember: (spot: string) => void; go: Navigate }) {
  const archive = useArchive(true, company, 'a', 'group', [], go)
  return (
    <>
      {(['book', 'shelf'] as const).map((id) => (
        <button
          key={id}
          type="button"
          data-spot={archiveSpots[id]}
          onClick={() => {
            if (!archive.open(id, archiveSpots[id], remember)) {
              go('knowledge')
            }
          }}
        >
          {id}
        </button>
      ))}
      {archive.dialog}
    </>
  )
}

function ArchiveVisit({ room = 'dept/km', opened }: { room?: string; opened: () => void }) {
  const [current, select] = useState<Destination>({})
  const root = useRef<HTMLElement>(null)
  const remember = useDeskEscape(!!current.desk, () => select({}), root, room, current)
  return (
    <main
      ref={root}
      data-room={room}
      onClickCapture={(e) => {
        if (e.target instanceof HTMLButtonElement && e.target.dataset.spot) {
          opened()
        }
      }}
    >
      {current.desk ? (
        <button type="button" onClick={() => select({ desk: 'gallery' })}>
          {current.desk}
        </button>
      ) : (
        <ArchiveRoom
          remember={remember}
          go={(action) => {
            if (action === 'knowledge') {
              select({ desk: action })
            }
          }}
        />
      )}
    </main>
  )
}

it.each(['book', 'shelf'] as const)(
  'returns Escape to the keyboard fixture %s without opening it again',
  async (id) => {
    const opened = vi.fn()
    const view = render(<ArchiveVisit opened={opened} />)
    const button = view.getByText(id)
    button.focus()
    const matches = button.matches.bind(button)
    vi.spyOn(button, 'matches').mockImplementation((s) => s === ':focus-visible' || matches(s))
    fireEvent.click(button, { detail: 0 })
    await view.findByText(id === 'book' ? 'knowledge' : '环形书架')
    expect(button.isConnected).toBe(id === 'shelf')
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('data-spot')).toBe(archiveSpots[id])
    )
    expect(document.activeElement).toBe(view.getByText(id))
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(opened).toHaveBeenCalledTimes(1)
    expect(reopen()).toHaveLength(0)
  }
)
it.each([
  'pointer',
  'other',
  'company',
  'room',
  'elsewhere',
  'editing',
  'replacement',
  'browse',
  'shelf-pointer',
  'shelf-gone'
])('does not reclaim an unrelated office focus (%s)', async (mode) => {
  const id = mode.startsWith('shelf') || mode === 'browse' ? 'shelf' : 'book'
  const opened = vi.fn()
  const view = render(<ArchiveVisit opened={opened} />)
  const button = view.getByText(id)
  button.focus()
  const matches = button.matches.bind(button)
  const mouse = mode.endsWith('pointer')
  vi.spyOn(button, 'matches').mockImplementation((s) =>
    s === ':focus-visible' ? !mouse : matches(s)
  )
  if (mode === 'other') {
    button.dataset.spot = 'other'
  }
  fireEvent.click(button, { detail: mouse ? 1 : 0 })
  await view.findByText(id === 'book' ? 'knowledge' : '环形书架')
  const closed = vi.fn()
  const off = subscribeOverlayCloses(closed)
  try {
    if (mode === 'replacement') {
      fireEvent.click(view.getByText('knowledge'))
    }
    if (mode === 'company') {
      profile = 'another'
    }
    if (mode === 'room') {
      view.rerender(<ArchiveVisit room="dept/other" opened={opened} />)
    }
    if (mode === 'elsewhere') {
      view.container.tabIndex = -1
      view.container.focus()
    }
    if (mode === 'shelf-gone') {
      button.dataset.spot = 'replacement'
    }
    if (mode === 'editing') {
      const field = document.createElement('input')
      view.container.appendChild(field)
      fireEvent.keyDown(field, { key: 'Escape' })
      expect(view.getByText('knowledge')).toBeTruthy()
      return
    }
    if (mode === 'browse') {
      fireEvent.click(view.getByText('翻档案'))
    } else {
      fireEvent.keyDown(document, { key: 'Escape' })
    }
    if (id === 'shelf') {
      await waitFor(() => expect(closed).toHaveBeenCalled())
    }
    if (mode === 'browse') {
      expect(view.getByText('knowledge')).toBeTruthy()
    } else {
      expect(view.getByText(id)).toBeTruthy()
    }
    if (mode === 'elsewhere') {
      expect(document.activeElement).toBe(view.container)
    }
    expect(document.activeElement?.hasAttribute('data-spot')).toBe(false)
    expect(opened).toHaveBeenCalledTimes(1)
    expect(reopen()).toHaveLength(0)
  } finally {
    off()
  }
})
