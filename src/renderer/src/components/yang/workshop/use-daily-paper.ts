import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { onWindowActiveChange, readWindowActive } from '@/lib/window-activity/use-window-active'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import type { DiscoveryRequest, DiscoveryResult } from '../../../../../shared/yang-discovery'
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

const key = 'yang.office.paper.read.v1'
function lastRead() {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

// One transient IPC result for all open readers. Persist only the opaque edition already seen.
type Paper = {
  result?: DiscoveryResult
  pending: boolean
  source: number
  seen: string | null
  folded?: string
}
export const usePaper = create<Paper>(() => ({ pending: false, seen: lastRead(), source: 0 }))
const bridge = () => ('yangDiscovery' in window.api ? window.api.yangDiscovery : undefined)
const minuteOf = (now: number) => Math.floor(now / 60_000)
let checked = -1
let flight: { day: string; action: DiscoveryRequest['action'] } | undefined

export function markPaperRead(version: string, fold = false) {
  usePaper.setState({ seen: version, folded: fold ? version : undefined })
  try {
    localStorage.setItem(key, version)
  } catch {
    // The current window still remembers the edition.
  }
}

export function releasePaper() {
  flight = undefined
  checked = -1
  usePaper.setState((s) => ({
    result: undefined,
    pending: false,
    folded: undefined,
    source: s.source + 1
  }))
}

async function load(request: DiscoveryRequest) {
  const read = bridge()
  const day = dayOf(Date.now())
  if (!read || (flight && (flight.action !== 'read' || flight.day === day))) {
    return
  }
  const ticket = { action: request.action, day }
  flight = ticket
  checked = minuteOf(Date.now())
  usePaper.setState({ pending: true })
  try {
    const next = await read(request)
    if (flight === ticket && next.status !== 'canceled') {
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
  }, [today, revision, monitor])
}

// Borrow the office's visible-window minute clock only while today's file is still missing.
// A ready edition refreshes on opening, restoring the window and crossing midnight.
export function usePaperCalendar() {
  const today = useNowSnapshot(60_000, dayOf)
  const waiting = usePaper(
    ({ result }) =>
      result?.status === 'missing' ||
      result?.status === 'empty' ||
      result?.status === 'changed' ||
      result?.status === 'unavailable' ||
      (result?.status === 'ready' && result.day !== today)
  )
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
  const result = usePaper((s) => s.result)
  const pending = usePaper((s) => s.pending)
  const folded = usePaper((s) => s.folded)
  const seen = usePaper((s) => s.seen)
  const source = usePaper((s) => s.source)
  const [expanded, setExpanded] = useState<number>()
  const enabled = !!bridge()
  useSource(today, revision)
  const ready = result?.status === 'ready' && result.day === today ? result : null
  const open = !!ready && expanded === source
  useEffect(() => {
    if (open && ready && !pending && folded !== ready.version && seen !== ready.version) {
      markPaperRead(ready.version)
    }
  }, [ready, pending, open, folded, seen])
  function show(next: boolean) {
    setExpanded(next ? source : undefined)
    if (next && ready) {
      markPaperRead(ready.version)
    }
  }
  const message = !enabled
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
