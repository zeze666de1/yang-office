// A bot's page opens with its panel showing until the owner closes it there; Orca then remembers, per bot.
// Leaving bots puts back how the panel was before, so other workspaces keep their own choice; that choice
// lives in the store (and is what persists), so a restart or an unmounted sidebar cannot lose it.
import { useEffect, useRef } from 'react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isBotWindow,
  isMainWindow,
  isTabWindow
} from '@/lib/workspace/ownership/window-ownership-client'
import { selectRightSidebarOwnerWorktreeId } from '@/lib/workspace/creation/worktree-creation-surface'
import {
  RIGHT_SIDEBAR_MIN_NON_SIDEBAR_AREA,
  RIGHT_SIDEBAR_MIN_WIDTH,
  selectRightSidebarOccupiedWidth
} from '../right-sidebar/layout/right-sidebar-width'
import { useBotForWorkspace } from './bot-workspace'
import type { ActiveRightSidebarTab } from '../../../../shared/ui-chrome/ui-chrome-types'

import { useResetOtherBotConnectorPage } from './bot-connector-page'

const CLOSED_KEY = 'orca.bots.panelClosed'

function readClosed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(CLOSED_KEY) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function rememberClosed(botId: string, closed: boolean): void {
  const ids = readClosed()
  if (ids.has(botId) === closed) {
    return
  }
  if (closed) {
    ids.add(botId)
  } else {
    ids.delete(botId)
  }
  try {
    window.localStorage.setItem(CLOSED_KEY, JSON.stringify([...ids]))
  } catch {}
}

/** What the panel showed at one commit: the bot page (if any), open or closed, its tab, and the sidebar's last route request. */
export type BotPanelFrame = {
  botId: string | null
  compactRoom?: boolean
  open: boolean
  tab: ActiveRightSidebarTab
  routeRequestId: number
}

export type BotPanelStep = {
  /** Open or close the panel. */
  open?: boolean
  /** Remember the owner opened or closed this bot's panel. */
  remember?: { botId: string; closed: boolean }
  /** Workspace choice while a bot page or a narrow room temporarily owns the panel. */
  beforeBots: boolean | null
}

/**
 * Entering a bot's page applies its remembered panel; leaving bots puts back the panel from before.
 * A sidebar request made with the navigation (an Up next reveal, say) wins over both.
 */
export function botPanelStep(
  previous: BotPanelFrame,
  current: BotPanelFrame,
  beforeBots: boolean | null,
  closedBots: ReadonlySet<string>
): BotPanelStep {
  const requested =
    current.routeRequestId !== previous.routeRequestId || current.open !== previous.open
  // The normal width clamp bottoms out at the panel minimum. Yield that column
  // once on entry. Explicit reveals and toggles still work while in this room.
  if (current.compactRoom && !current.botId) {
    const before = beforeBots ?? current.open
    return previous.compactRoom || requested || !current.open
      ? { beforeBots: before }
      : { open: false, beforeBots: before }
  }
  // A tab-only route must not turn the temporary room fold into a workspace preference.
  if (!current.botId) {
    const explicitOpenChange = previous.compactRoom ? current.open !== previous.open : requested
    return explicitOpenChange || beforeBots === null || beforeBots === current.open
      ? { beforeBots: null }
      : { open: beforeBots, beforeBots: null }
  }
  if (current.botId !== previous.botId) {
    const before = beforeBots ?? previous.open
    const wanted = !closedBots.has(current.botId)
    return requested || wanted === current.open
      ? { beforeBots: before }
      : { open: wanted, beforeBots: before }
  }
  // The owner's own toggle is remembered; a reveal that opens the panel decides nothing for next time.
  return current.open !== previous.open && current.routeRequestId === previous.routeRequestId
    ? { remember: { botId: current.botId, closed: !current.open }, beforeBots }
    : { beforeBots }
}

export type BotTabStep = {
  /** Put this tab back. */
  tab?: ActiveRightSidebarTab
  /** The workspace tab a bot page's tabs stand in for; null outside bots. */
  tabBeforeBots: ActiveRightSidebarTab | null
}

/** A bot page's tabs never become the workspace tab: leaving bots puts back the tab from before, unless the navigation routed the sidebar. */
export function botTabStep(
  previous: BotPanelFrame,
  current: BotPanelFrame,
  tabBeforeBots: ActiveRightSidebarTab | null
): BotTabStep {
  if (!current.botId) {
    const requested = current.routeRequestId !== previous.routeRequestId
    return requested || tabBeforeBots === null || tabBeforeBots === current.tab
      ? { tabBeforeBots: null }
      : { tab: tabBeforeBots, tabBeforeBots: null }
  }
  return { tabBeforeBots: tabBeforeBots ?? previous.tab }
}

export function useBotPanelMemory(): void {
  // Creation is no bot's page: the panel from before bots shows there, and a cancel re-enters the bot's page.
  const owner = useAppStore(selectRightSidebarOwnerWorktreeId)
  const bot = useBotForWorkspace(owner)
  useResetOtherBotConnectorPage(bot)
  // Popped-out single-tab windows own their right sidebar per window without bot-panel auto-open.
  const botId = isTabWindow() ? null : (bot?.id ?? null)
  // Use the same rail, sidebar and activity-strip accounting as the native
  // panel clamp. Do not depend on rightSidebarOpen: folding must not retrigger it.
  const roomMinimum = useAppStoreFields(
    [
      'activeView',
      'activeWorkspaceKey',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'groupsByWorktree',
      'unifiedTabsByWorktree',
      'activityBarPosition',
      'settings',
      'appRailPreview',
      'appRailIntroStage',
      'sidebarOpen',
      'sidebarWidth'
    ],
    (state) => {
      const front = selectFrontTab(state)
      // A locally opened room can omit executionHostId. Never fold a remote tab.
      if (
        front?.contentType !== 'room' ||
        (front.executionHostId !== undefined && front.executionHostId !== 'local') ||
        !owner ||
        (!isMainWindow() && !isBotWindow()) ||
        isPairedWebClientWindow()
      ) {
        return 0
      }
      return (
        selectRightSidebarOccupiedWidth(state) +
        RIGHT_SIDEBAR_MIN_WIDTH +
        RIGHT_SIDEBAR_MIN_NON_SIDEBAR_AREA
      )
    }
  )
  const narrow = useMediaQuery(`(width < ${roomMinimum}px)`)
  const compactRoom = roomMinimum > 0 && narrow && !botId
  const open = useAppStoreKey('rightSidebarOpen')
  const tab = useAppStoreKey('rightSidebarTab')
  const routeRequestId = useAppStoreKey('rightSidebarRouteRequestId')
  const last = useRef<BotPanelFrame>({ botId: null, open, tab, routeRequestId })

  // Why an effect: the panel follows navigation, which arrives from many places outside this hook.
  useEffect(() => {
    const current = { botId, compactRoom, open, tab, routeRequestId }
    const { rightSidebarOpenBeforeBots: beforeBots, rightSidebarTabBeforeBots: tabBeforeBots } =
      useAppStore.getState()
    const step = botPanelStep(last.current, current, beforeBots, readClosed())
    const tabStep = botTabStep(last.current, current, tabBeforeBots)
    // Never mistake our temporary fold for an owner's toggle on the next navigation.
    last.current = compactRoom && step.open === false ? { ...current, open: false } : current
    if (step.remember) {
      rememberClosed(step.remember.botId, step.remember.closed)
    }
    if (
      step.open !== undefined ||
      step.beforeBots !== beforeBots ||
      tabStep.tab !== undefined ||
      tabStep.tabBeforeBots !== tabBeforeBots
    ) {
      // Why not setRightSidebarTab: a restore is no route request, so folder tab memory keeps its say.
      useAppStore.setState({
        rightSidebarOpenBeforeBots: step.beforeBots,
        rightSidebarTabBeforeBots: tabStep.tabBeforeBots,
        ...(step.open !== undefined && { rightSidebarOpen: step.open }),
        ...(tabStep.tab !== undefined && { rightSidebarTab: tabStep.tab })
      })
    }
  }, [botId, compactRoom, open, tab, routeRequestId])
}
