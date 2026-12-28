import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { botErrorMessage } from '@/components/bots/bot-presentation'
import { createBot, readHostBots, refreshBotHost } from '@/lib/bot-catalog'
import {
  readBotHostListFailed,
  readBotHostListed,
  readBotHostState
} from '@/lib/bot-catalog-snapshot'
import { readBotGroupsForOpen } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { LOCAL_EXECUTION_HOST_ID as local } from '../../../../../shared/execution-host/execution-host'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { setBuilding } from '../building/preferences'
import { currentDirectory, commitDirectory } from '../company/directory-store'
import type { Seat, Picks, Single } from './plan'
import { openOffice, type OpeningApi, type Order, type Pending, type Progress } from './opening'

async function staff(afterHire = false) {
  // createBot already awaits refreshBotHost before returning the stamped id.
  if (!afterHire) {
    await refreshBotHost(local)
  }
  if (
    readBotHostListFailed(local) ||
    !readBotHostListed(local) ||
    readBotHostState(local) !== 'live'
  ) {
    throw new Error('本机名册没读全。请检查连接，刷新后再继续。')
  }
  return { bots: readHostBots(local), directory: currentDirectory() }
}

async function groups() {
  const list = await readBotGroupsForOpen(local)
  if (!list) {
    throw new Error('没读到本机群列表，请刷新后核对总办群。')
  }
  return list
}

const nativeOffice: OpeningApi = {
  staff,
  groups,
  hire: (params) => createBot(local, params),
  gather: async (name, botIds) => {
    const result = await callBotGroupRpc<{ group: BotGroup }>(
      { hostId: local },
      'bots.groups.create',
      { name, botIds }
    )
    return result.group
  },
  directory: currentDirectory,
  save: commitDirectory,
  rename: (name) => setBuilding({ name })
}

const pending: Pending = { cards: new Map() }
const listeners = new Set<() => void>()
let last: Progress = { people: [] }

// Keep an interrupted form only for this renderer session, including the role
// exclusions. Reopening a single hire must never silently switch to nine hires.
type Draft = {
  name: string
  mode: 'team' | 'single'
  picks: Picks
  single: Single
  setup: Seat['setup']
  withRoom: boolean
  roomId?: string
}
let draft: (Draft & { profile: string }) | undefined
export function keepOpeningDraft(form: Draft) {
  const profile = useAppStore.getState().activeOrcaProfileId
  draft = profile ? { ...form, profile } : undefined
}

export function interruptedOpening() {
  return draft?.profile === useAppStore.getState().activeOrcaProfileId ? draft : undefined
}

function publish(progress: Progress) {
  if (progress.done) {
    draft = undefined
  }
  last = progress
  for (const notify of listeners) {
    notify()
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

export function useOpening() {
  return useSyncExternalStore(subscribe, () => last)
}

export function clearReceipt() {
  if (!last.active) {
    draft = undefined
    publish({ people: [] })
  }
}

export async function startOpening(order: Order, form: Draft) {
  if (last.active) {
    return
  }
  keepOpeningDraft(form)
  publish({ active: '核对开张名单', people: [] })
  try {
    const start = () => openOffice(nativeOffice, order, pending, publish)
    await (navigator.locks
      ? navigator.locks.request('yang.office.opening', { ifAvailable: true }, async (lock) => {
          if (!lock) {
            throw new Error('另一扇窗口正在开张。请稍后刷新名册。')
          }
          await start()
        })
      : start())
  } catch (error) {
    const detail =
      error instanceof Error && error.constructor === Error && /\p{Script=Han}/u.test(error.message)
        ? error.message
        : botErrorMessage(error)
    publish({ people: last.people, problem: `${last.active} · ${detail}` })
    await Promise.allSettled([staff(), ...(order.room === false ? [] : [groups()])])
  }
}

export async function refreshRegister() {
  await Promise.all([staff(), groups()])
}
