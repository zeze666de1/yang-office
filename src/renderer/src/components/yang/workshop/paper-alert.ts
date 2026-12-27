import { useEffect, useLayoutEffect } from 'react'
import { create } from 'zustand'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { RoomSignal } from '../chat/room-signals'
import { companyKey } from '../company/profile-key'
import { useCompany } from '../company/roster'
import { localHeadOffice } from './head-office'
import { dayOf, isDiscoveryReport, roomRows } from './history'
import { releasePaper, usePaper, usePaperCalendar } from './use-daily-paper'

type Receipt = { at: number; engineer?: string }
type Indicator = { version: string; room?: string; at?: number | null; unread: boolean }
export const usePaperIndicator = create<Indicator | null>(() => null)
const useReports = create<Map<string, Receipt[]>>(() => new Map())

/** Announcing an edition once does not mark it read. Keep only its opaque version per profile. */
export function claimPaperNotice(version: string) {
  const { profile, result } = usePaper.getState()
  if (!profile || result?.status !== 'ready' || result.version !== version) {
    return false
  }
  try {
    const key = companyKey('yang.office.paper.announced.v1', profile)
    if (localStorage.getItem(key) === version) {
      return false
    }
    localStorage.setItem(key, version)
  } catch {
    // The window's own guard still deduplicates when storage is unavailable.
  }
  return true
}

// Reuse the inbox's room page. Keep only dates and the IDs needing a department check.
// No second transcript request, message body, room cursor or background job.
export function observePaperReplies(page: BotGroupTranscript) {
  try {
    rememberReplies(page)
  } catch {
    // An optional indicator must never block the inbox cursor.
  }
}

function rememberReplies(page: BotGroupTranscript) {
  const group = page.group
  if (group.hostId !== 'local' || group.remoteMembers?.length) {
    return
  }
  const previous = useReports.getState()
  const known = previous.get(group.id)
  const candidates = page.messages.filter(
    (m) => !m.threadId && (m.automationRun?.automation.name ?? m.text).includes('发现岗')
  )
  if (!known && !candidates.length) {
    return
  }
  const rows = roomRows({ ...page, messages: candidates }, group.id)
  const first = page.messages.at(0)?.createdAt
  const reports = rows.flatMap((row): Receipt[] =>
    isDiscoveryReport(row, true)
      ? [
          {
            at: row.post.createdAt,
            engineer: row.post.automationRun?.automation.bot ? undefined : row.turn.botId
          }
        ]
      : []
  )
  if (page.hasEarlier && first && known) {
    reports.push(...known.filter((r) => r.at < first && dayOf(r.at) === dayOf(Date.now())))
  }
  if (JSON.stringify(known) === JSON.stringify(reports)) {
    return
  }
  const next = new Map(previous)
  if (reports.length) {
    next.set(group.id, reports)
  } else {
    next.delete(group.id)
  }
  useReports.setState(next, true)
}

export function usePaperMonitor(groups: readonly RoomSignal[]) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const today = usePaperCalendar()
  const company = useCompany()
  const room = localHeadOffice(company)?.id
  const reports = useReports((records) => (room ? records.get(room) : undefined))
  const version = usePaper(({ result, profile: owner }) =>
    owner === profile && result?.status === 'ready' && result.day === today
      ? result.version
      : undefined
  )
  const seen = usePaper((s) => s.seen)
  const loaded =
    company.groupsLoaded &&
    (!room ||
      (company.state !== 'loading' && groups.some((g) => g.room === room && g.group === room)))
  const at =
    reports?.reduce<number | null>((latest, report) => {
      if (
        dayOf(report.at) !== today ||
        (report.engineer &&
          !company.people.some((p) => p.id === report.engineer && p.profile.departmentId === 'eng'))
      ) {
        return latest
      }
      return Math.max(latest ?? 0, report.at)
    }, null) ?? null
  useEffect(() => {
    const unread = loaded && !at && !!version && seen !== version
    usePaperIndicator.setState(
      version ? { version, room, at: loaded && room ? at : undefined, unread } : null,
      true
    )
  }, [room, loaded, version, at, seen])
  useLayoutEffect(
    () => () => {
      releasePaper()
      useReports.setState(new Map(), true)
      usePaperIndicator.setState(null, true)
    },
    [profile]
  )
}

export const usePaperAlert = () => usePaperIndicator((item) => !!item?.unread)
