// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { PersistedUIState } from '../../../../shared/orca-profiles/persisted-ui-state-types'
import {
  capturePersistedUIWriteBaseline,
  diffPersistedUIWriteFields,
  persistedUIWriteFieldsToWireUpdate
} from '@/store/slices/ui/persisted-ui-write-baseline'
import { makePersistedUI } from '@/store/slices/ui/ui-slice-test-harness'
import { makeVisiblePendingWorktreeCreation } from '@/lib/workspace/creation/pending-worktree-creation.test-fixture'
import { selectRightSidebarOwnerWorktreeId } from '@/lib/workspace/creation/worktree-creation-surface'
import { useBotPanelMemory } from './use-bot-panel-memory'

const BOT_HOME = 'bot-home'

vi.mock('./bot-workspace', () => ({
  useBotForWorkspace: (workspaceId: string | null) =>
    workspaceId === BOT_HOME ? { id: 'bot-1' } : null
}))

const freshState = useAppStore.getState()

/** Starts the app on `workspaceId` from `persisted`, the way a launch hydrates the profile. */
function launch(persisted: PersistedUIState, workspaceId: string): void {
  useAppStore.setState(freshState, true)
  useAppStore.getState().hydratePersistedUI(persisted, 'startup')
  useAppStore.setState({ activeWorktreeId: workspaceId })
  renderHook(() => useBotPanelMemory())
}

function navigate(workspaceId: string): void {
  act(() => useAppStore.setState({ activeWorktreeId: workspaceId }))
}

/** Shows the creation surface over the active workspace, as starting a new workspace does. */
function startCreation(): void {
  act(() =>
    useAppStore.setState({
      activeView: 'terminal',
      pendingWorktreeCreations: { c1: makeVisiblePendingWorktreeCreation('c1') },
      activePendingCreationId: 'c1'
    })
  )
}

/** What the persisted-UI writer would save now. */
function pendingWrite(): Partial<PersistedUIState> {
  const state = useAppStore.getState()
  if (!state.persistedUIWriteBaseline) {
    throw new Error('UI not hydrated')
  }
  return persistedUIWriteFieldsToWireUpdate(
    diffPersistedUIWriteFields(
      capturePersistedUIWriteBaseline(state),
      state.persistedUIWriteBaseline
    )
  )
}

function roomWindow(initial: number) {
  const media = new Map<string, EventTarget & { matches: boolean }>()
  let width = initial
  const narrow = (query: string) => width < Number(query.match(/^\(width < (\d+)px\)$/)?.[1])
  vi.stubGlobal('matchMedia', (query: string) => {
    const entry = Object.assign(new EventTarget(), { matches: narrow(query) })
    media.set(query, entry)
    return entry
  })
  return (next: number) => {
    width = next
    act(() => {
      for (const [query, entry] of media) {
        const matches = narrow(query)
        if (matches !== entry.matches) {
          entry.matches = matches
          entry.dispatchEvent(Object.assign(new Event('change'), { matches }))
        }
      }
    })
  }
}

function enterRoom(host?: 'local' | 'runtime:remote') {
  const group = { id: 'focused', worktreeId: 'ws', activeTabId: 'room', tabOrder: ['room'] }
  act(() =>
    useAppStore.setState({
      activeView: 'terminal',
      activeWorkspaceKey: null,
      activeWorktreeId: 'ws',
      activeGroupIdByWorktree: { ws: group.id },
      groupsByWorktree: { ws: [group] },
      unifiedTabsByWorktree: {
        ws: [
          {
            id: 'room',
            groupId: group.id,
            worktreeId: 'ws',
            contentType: 'room',
            entityId: 'project',
            ...(host && { executionHostId: host }),
            label: 'Group',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 0
          }
        ]
      }
    })
  )
}

describe('useBotPanelMemory', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.stubGlobal('api', { ui: { set: async () => {} } })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('yields the right column only below 280 + 220 + 320 and restores on leaving the room', () => {
    const resize = roomWindow(1366)
    launch(makePersistedUI({ sidebarOpen: true, sidebarWidth: 280, rightSidebarOpen: true }), 'ws')
    enterRoom()
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    resize(688)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(useAppStore.getState().sidebarOpen).toBe(true)
    expect(pendingWrite()).toEqual({})
    resize(820)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    resize(819)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    act(() => useAppStore.setState({ activeView: 'office' }))
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()
    expect(pendingWrite()).toEqual({})
  })

  it('temporarily folds a bot window room without changing either sidebar preference', () => {
    vi.stubGlobal('api', {
      ui: { set: async () => {} },
      ownership: { windowKey: 'bot-group', windowKind: 'bot' }
    })
    const resize = roomWindow(1366)
    const saved = makePersistedUI({
      sidebarOpen: true,
      sidebarWidth: 280,
      rightSidebarOpen: true,
      rightSidebarWidth: 350
    })
    launch(saved, 'ws')
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    resize(688)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBe(true)
    expect(pendingWrite()).toEqual({})
    act(() => useAppStore.getState().toggleRightSidebar())
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    act(() => useAppStore.getState().toggleRightSidebar())
    resize(1366)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    resize(688)
    enterRoom('runtime:remote')
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    enterRoom()
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    navigate('other')
    expect(useAppStore.getState()).toMatchObject({
      sidebarOpen: true,
      sidebarWidth: 280,
      rightSidebarOpen: true,
      rightSidebarWidth: 350,
      rightSidebarOpenBeforeBots: null
    })
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()
    expect(pendingWrite()).toEqual({})
  })

  it('keeps explicit toggles usable and respects a synced workspace choice on exit', () => {
    const resize = roomWindow(688)
    const saved = makePersistedUI({ sidebarOpen: true, sidebarWidth: 280, rightSidebarOpen: true })
    launch(saved, 'ws')
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    act(() => useAppStore.getState().toggleRightSidebar())
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    act(() =>
      useAppStore.getState().hydratePersistedUI({ ...saved, rightSidebarOpen: false }, 'sync')
    )
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    resize(1366)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(pendingWrite()).toEqual({})
  })

  it('keeps an initially closed workspace panel closed after a temporary reveal', () => {
    const resize = roomWindow(688)
    launch(makePersistedUI({ sidebarOpen: true, sidebarWidth: 280, rightSidebarOpen: false }), 'ws')
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    act(() => useAppStore.getState().toggleRightSidebar())
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(pendingWrite()).toEqual({})
    resize(1366)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(pendingWrite()).toEqual({})
  })

  it('restores the workspace panel on a tab-only route out of a narrow room', () => {
    roomWindow(688)
    launch(
      makePersistedUI({
        sidebarOpen: true,
        sidebarWidth: 280,
        rightSidebarOpen: true,
        rightSidebarTab: 'source-control'
      }),
      'ws'
    )
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBe(true)
    expect(pendingWrite()).toEqual({})
    act(() => {
      useAppStore.getState().setRightSidebarTab('checks')
      useAppStore.setState({ activeView: 'office' })
    })
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(useAppStore.getState().rightSidebarTab).toBe('checks')
    expect(pendingWrite()).toEqual({ rightSidebarTab: 'checks' })
  })

  it('honours an explicit Files reveal on the same commit as leaving a narrow room', () => {
    roomWindow(688)
    launch(
      makePersistedUI({
        sidebarOpen: true,
        sidebarWidth: 280,
        rightSidebarOpen: false,
        rightSidebarTab: 'source-control'
      }),
      'ws'
    )
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBe(false)
    act(() => {
      useAppStore.getState().showRightSidebarFiles()
      useAppStore.setState({ activeView: 'office' })
    })
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(useAppStore.getState().rightSidebarTab).toBe('explorer')
    expect(useAppStore.getState().rightSidebarExplorerView).toBe('files')
    expect(pendingWrite()).toMatchObject({ rightSidebarOpen: true, rightSidebarTab: 'explorer' })
  })

  it('leaves other windows, remote rooms and rooms with a hidden left list alone', () => {
    roomWindow(688)
    launch(makePersistedUI({ sidebarOpen: true, sidebarWidth: 280, rightSidebarOpen: true }), 'ws')
    enterRoom('runtime:remote')
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    act(() => useAppStore.setState({ sidebarOpen: false }))
    enterRoom('local')
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    vi.stubGlobal('api', { ownership: { windowKey: 'tab-group', windowKind: 'tab' } })
    act(() => useAppStore.setState({ sidebarOpen: true }))
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
  })

  it('keeps a closed workspace sidebar closed after restarting on a bot page', () => {
    const persisted = makePersistedUI({ rightSidebarOpen: false })
    launch(persisted, 'ws')
    navigate(BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(pendingWrite()).toEqual({})

    cleanup()
    launch({ ...persisted, ...pendingWrite() }, BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    navigate('ws')

    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(pendingWrite()).toEqual({})
  })

  it('applies a synced workspace preference on leaving bots without touching the bot panel', () => {
    launch(makePersistedUI({ rightSidebarOpen: true }), 'ws')
    navigate(BOT_HOME)

    act(() =>
      useAppStore
        .getState()
        .hydratePersistedUI(makePersistedUI({ rightSidebarOpen: false }), 'sync')
    )
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()

    navigate('ws')
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(pendingWrite()).toEqual({})
  })

  it('restores the workspace sidebar when remounted after leaving a bot page unmounted', () => {
    launch(makePersistedUI({ rightSidebarOpen: false }), 'ws')
    navigate(BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)

    cleanup()
    navigate('ws')
    renderHook(() => useBotPanelMemory())

    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(pendingWrite()).toEqual({})
  })
  it('does not auto-open or hijack right sidebar persistence in a popped-out tab window', () => {
    vi.stubGlobal('api', {
      ui: { set: async () => {} },
      ownership: { windowKey: 'tab-bot-1', windowKind: 'tab' }
    })

    launch(makePersistedUI({ rightSidebarOpen: false }), BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(useAppStore.getState().rightSidebarOpenBeforeBots).toBeNull()
    expect(pendingWrite()).toEqual({})

    act(() => useAppStore.getState().toggleRightSidebar())
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(pendingWrite()).toEqual({ rightSidebarOpen: true })
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()
  })

  it('keeps the workspace tab when a bot page tab is picked', () => {
    launch(makePersistedUI({ rightSidebarOpen: true, rightSidebarTab: 'source-control' }), 'ws')
    navigate(BOT_HOME)
    act(() => useAppStore.getState().setRightSidebarTab('bot-connectors'))
    expect(useAppStore.getState().rightSidebarTab).toBe('bot-connectors')
    expect(pendingWrite()).toEqual({})

    navigate('ws')
    expect(useAppStore.getState().rightSidebarTab).toBe('source-control')
    expect(useAppStore.getState().rightSidebarTabBeforeBots).toBeNull()
    expect(pendingWrite()).toEqual({})
  })

  it('lets a sidebar route made with leaving bots win over the workspace tab', () => {
    launch(makePersistedUI({ rightSidebarOpen: true, rightSidebarTab: 'source-control' }), 'ws')
    navigate(BOT_HOME)
    act(() => {
      useAppStore.getState().setRightSidebarTab('checks')
      useAppStore.setState({ activeWorktreeId: 'ws' })
    })
    expect(useAppStore.getState().rightSidebarTab).toBe('checks')
    expect(pendingWrite()).toEqual({ rightSidebarTab: 'checks' })
  })

  it('shows the panel from before bots while a workspace is created from a bot page', () => {
    launch(makePersistedUI({ rightSidebarOpen: false }), 'ws')
    navigate(BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)

    startCreation()
    expect(selectRightSidebarOwnerWorktreeId(useAppStore.getState())).toBeNull()
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)

    // Activation hands off in one write (as setActiveWorktree does), so no bot page shows in between.
    act(() => useAppStore.setState({ activeWorktreeId: 'ws', activePendingCreationId: null }))
    expect(selectRightSidebarOwnerWorktreeId(useAppStore.getState())).toBe('ws')
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()
    expect(pendingWrite()).toEqual({})
  })

  it('reopens the bot panel when creation from its page is cancelled', () => {
    launch(makePersistedUI({ rightSidebarOpen: false }), 'ws')
    navigate(BOT_HOME)
    startCreation()
    expect(useAppStore.getState().rightSidebarOpen).toBe(false)

    act(() => useAppStore.getState().setActivePendingWorktreeCreation(null))

    expect(selectRightSidebarOwnerWorktreeId(useAppStore.getState())).toBe(BOT_HOME)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    expect(window.localStorage.getItem('orca.bots.panelClosed')).toBeNull()
    expect(pendingWrite()).toEqual({})
  })
})
