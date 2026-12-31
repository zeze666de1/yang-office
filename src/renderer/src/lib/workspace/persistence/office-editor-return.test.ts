// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { beginPendingTab } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { makeTabGroup, makeUnifiedTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { tabSchema } from '../../../../../shared/workspace-session/workspace-session-tab-schemas'
import { noteOfficeEditor, officeEditorReturn } from './office-editor-return'

const tab = makeUnifiedTab({
  id: 'view',
  worktreeId: 'folder:team',
  groupId: 'group',
  executionHostId: 'local',
  contentType: 'editor',
  entityId: '/project/plan.md',
  label: 'plan.md',
  createdAt: 100
})
const opened = { fileId: tab.entityId, groupId: tab.groupId, viewStateId: tab.id }

function restored(profile: string | null, patch: Partial<typeof tab> = {}) {
  const saved = tabSchema.parse(JSON.parse(JSON.stringify({ ...tab, ...patch })))
  const { id, groupId, worktreeId } = saved
  const group = makeTabGroup({ id: groupId, worktreeId, activeTabId: id, tabOrder: [id] })
  return {
    activeView: 'terminal',
    activeOrcaProfileId: profile,
    activeWorkspaceKey: worktreeId,
    activeGroupIdByWorktree: { [worktreeId]: groupId },
    groupsByWorktree: { [worktreeId]: [group] },
    unifiedTabsByWorktree: { [worktreeId]: [saved] }
  }
}

let state = restored('a')
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => state } }))

afterEach(() => {
  localStorage.clear()
  state = restored('a')
})

it('recognizes only the persisted editor view once its profile and workspace have loaded', () => {
  expect(officeEditorReturn(false)).toBeUndefined()
  noteOfficeEditor('a', opened, () => true)
  state = restored(null)
  expect(officeEditorReturn(true)).toBe('pending')
  state = restored('a', { label: 'renamed' })
  expect(officeEditorReturn(true)).toBe('pending')
  expect(officeEditorReturn(false)).toBe('match')
  for (const patch of [
    { id: 'other-view' },
    { entityId: '/other/plan.md' },
    { worktreeId: 'folder:other' },
    { groupId: 'other-group' },
    { executionHostId: 'ssh:other' },
    { createdAt: 101 }
  ] as const) {
    state = restored('a', patch)
    expect(officeEditorReturn(false)).toBeUndefined()
  }
  state = restored('b')
  expect(officeEditorReturn(false)).toBeUndefined()
})

it('does not let an old profile’s late layout frame replace the current profile’s record', () => {
  const settle = beginPendingTab('pending', tab.worktreeId, tab.entityId, { kind: 'open' })
  noteOfficeEditor('a', { ...opened, viewStateId: 'pending' }, () => true)
  state = restored('b')
  noteOfficeEditor('b', opened, () => true)
  settle(tab.id)
  expect(officeEditorReturn(false)).toBe('match')
  state = restored('a')
  expect(officeEditorReturn(false)).toBeUndefined()
})
