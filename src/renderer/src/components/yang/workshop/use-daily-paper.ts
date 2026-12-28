import { useEffect, useLayoutEffect, useState } from 'react'
import { create } from 'zustand'
import { onWindowActiveChange, readWindowActive } from '@/lib/window-activity/use-window-active'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { DiscoveryRequest, DiscoveryResult } from '../../../../../shared/yang-discovery'
import { companyKey } from '../company/profile-key'
import { dayOf } from './history'

const messages = {
  missing: '今天的原稿还没放进来。',
  empty: '今天的文件还是空的。',
  changed: '原稿或来源刚刚变动，点刷新再核对。',
  unavailable: '暂时读不到本机原稿，请核对文件夹和当天的文件。',
  large: '原稿较大，请在原文件夹查看。',
  unlinked: '还没选日报文件夹。',
  canceled: ''
}

const readKey = 'yang.office.paper.read.v1'
function lastRead(profile: string | null) {
  try {
    return profile ? localStorage.getItem(companyKey(readKey, profile)) : null
  } catch {
    return null
  }
}

// One transient IPC result for all open readers. Persist only the opaque edition already seen.
type Paper = {
  profile: string | null
  result?: DiscoveryResult
  pending: boolean
  source: number
  seen: string | null
  folded?: string
}
export const usePaper = create<Paper>(() => ({
  profile: null,
  pending: false,
  seen: null,
  source: 0
}))
const bridge = () => ('yangDiscovery' in window.api ? window.api.yangDiscovery : undefined)
const minuteOf = (now: number) => Math.floor(now / 60_000)
let checked = -1
let flight: { day: string; action: DiscoveryRequest['action'] } | undefined

/** Check the click against the current edition even between clock ticks. */
export function paperOwner(version: string) {
  const { profile, result } = usePaper.getState()
  return result?.status === 'ready' &&
    result.version === version &&
    result.day === dayOf(Date.now())
    ? profile
    : null
}

export function markPaperRead(version: string, fold = false) {
  const profile = paperOwner(version)
  if (!profile) {
    return
  }
  usePaper.setState({ seen: version, folded: fold ? version : undefined })
  try {
    localStorage.setItem(companyKey(readKey, profile), version)
  } catch {
    // The current window still remembers the edition.
  }
}

export function releasePaper(profile = usePaper.getState().profile) {
  flight = undefined
  checked = -1
  usePaper.setState((s) => ({
    profile,
    seen: lastRead(profile),
    result: undefined,
    pending: false,
    folded: undefined,
    source: s.source + 1
  }))
}

async function load(request: DiscoveryRequest) {
  if (request.action === 'reveal' && !paperOwner(request.version)) {
    request = { action: 'read' }
  }
  const read = bridge()
  const day = dayOf(Date.now())
  if (
    !read ||
    !usePaper.getState().profile ||
    (flight && (flight.action !== 'read' || flight.day === day))
  ) {
    return
  }
  const ticket = { action: request.action, day }
  flight = ticket
  checked = minuteOf(Date.now())
  usePaper.setState({ pending: true })
  try {
    const next = await read(request)
    if (flight === ticket && next.status !== 'canceled') {
      if (day !== dayOf(Date.now())) {
        flight = undefined
        await load({ action: 'read' })
        return
      }
      usePaper.setState((s) => ({
        result: next,
        ...(next.status !== 'ready' || request.action === 'pick'
          ? { folded: undefined, source: s.source + 1 }
          : {})
      }))
    }
  } catch {
    if (flight === ticket) {
      usePaper.setState((s) => ({ result: { status: 'unavailable' }, source: s.source + 1 }))
    }
  } finally {
    if (flight === ticket) {
      flight = undefined
      usePaper.setState({ pending: false })
    }
  }
}

function useSource(today: string, revision: number, monitor = false) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  useLayoutEffect(() => {
    // Drop the old grant, pending read and folded edition before painting another company.
    if (usePaper.getState().profile !== profile) {
      releasePaper(profile)
    }
  }, [profile])
  useEffect(() => {
    let previous = readWindowActive()
    const current = usePaper.getState().result
    if (!current || (previous !== false && (!monitor || current.status !== 'unlinked'))) {
      void load({ action: 'read' })
    }
    return onWindowActiveChange(() => {
      const active = readWindowActive()
      if (active && previous === false && usePaper.getState().result?.status !== 'unlinked') {
        void load({ action: 'read' })
      }
      previous = active
    })
  }, [today, revision, monitor, profile])
  return profile
}

// Share the window's visible clock. Only a change of Beijing date re-renders a reader.
export function usePaperDay() {
  return useNowSnapshot(1_000, dayOf)
}

// A morning draft can be revised while the office stays open. All readers share one check.
export function usePaperCalendar() {
  const today = usePaperDay()
  const waiting = usePaper(({ result }) => !!result && result.status !== 'unlinked')
  const minute = useNowSnapshot(60_000, minuteOf, waiting)
  useSource(today, 0, true)
  useEffect(() => {
    if (waiting && checked !== minuteOf(Date.now()) && readWindowActive() !== false) {
      void load({ action: 'read' })
    }
  }, [waiting, minute])
  return today
}

export function useDailyPaper(today: string, revision = 0) {
  const profile = useSource(today, revision)
  const result = usePaper((s) => (s.profile === profile ? s.result : undefined))
  const pending = usePaper((s) => s.pending)
  const folded = usePaper((s) => s.folded)
  const seen = usePaper((s) => s.seen)
  const source = usePaper((s) => s.source)
  const [expanded, setExpanded] = useState<number>()
  const enabled = !!bridge() && !!profile
  const ready = result?.status === 'ready' && result.day === today ? result : null
  const open = !!ready && expanded === source
  useEffect(() => {
    if (open && ready && !pending && folded !== ready.version && seen !== ready.version) {
      markPaperRead(ready.version)
    }
  }, [ready, pending, open, folded, seen])
  function show(next: boolean) {
    if (next && (!ready || !profile || paperOwner(ready.version) !== profile)) {
      void load({ action: 'read' })
      return false
    }
    setExpanded(next ? source : undefined)
    if (next && ready) {
      markPaperRead(ready.version)
    }
    return true
  }
  const message = !profile
    ? '正在核对当前公司…'
    : !enabled
      ? '当前版本仅支持查看群内回帖。'
      : !result
        ? '正在找今天的原稿…'
        : result.status === 'ready'
          ? messages.changed
          : messages[result.status]
  return {
    ready,
    message,
    linked: Boolean(result && result.status !== 'unlinked'),
    enabled,
    result,
    open,
    show,
    pending,
    load
  }
}
