import { useAppStore } from '@/store/index'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import type { EditorOpenResult } from '@/store/slices/editor/types/editor-open-link-intent'
import { afterPendingTab } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { isMainWindow } from '../ownership/window-ownership-identity'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { nameBasedUuid } from '../../../../../shared/workspace-layout/persistence/workspace-layout-minted-ids'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

const key = 'yang.office.editor-return.v1'

// The restored editor has no link source. Keep one opaque view identity, never a document path.
function identity(profile: string, tab: Tab): string {
  return nameBasedUuid(
    JSON.stringify([
      profile,
      tab.executionHostId,
      tab.worktreeId,
      tab.groupId,
      tab.id,
      tab.entityId,
      tab.createdAt
    ])
  )
}

export function officeSource(): string | null {
  const state = useAppStore.getState()
  return state.activeView === 'office' ? state.activeOrcaProfileId : null
}

export function noteOfficeEditor(
  profile: string,
  opened: EditorOpenResult,
  isCurrent: () => boolean
): void {
  if (!isMainWindow() || isWebClientLocation()) {
    return
  }
  afterPendingTab(opened.viewStateId, (shown) => {
    const state = useAppStore.getState()
    const tab = selectFrontTab(state)
    if (
      !isCurrent() ||
      state.activeOrcaProfileId !== profile ||
      tab?.contentType !== 'editor' ||
      tab.id !== shown ||
      tab.groupId !== opened.groupId ||
      tab.entityId !== opened.fileId
    ) {
      return
    }
    try {
      localStorage.setItem(key, identity(profile, tab))
    } catch {
      // Storage is optional. Opening the editor must still succeed.
    }
  })
}

export function officeEditorReturn(loading: boolean): 'pending' | 'match' | undefined {
  const state = useAppStore.getState()
  if (state.activeView !== 'terminal' || isWebClientLocation()) {
    return undefined
  }
  try {
    const last = localStorage.getItem(key)
    if (last && loading) {
      return 'pending'
    }
    if (!last || !state.activeOrcaProfileId) {
      return undefined
    }
    const tab = selectFrontTab(state)
    if (tab?.contentType === 'editor' && last === identity(state.activeOrcaProfileId, tab)) {
      return 'match'
    }
  } catch {
    // With no evidence of an office return, keep the ordinary workspace decision.
  }
  return undefined
}
