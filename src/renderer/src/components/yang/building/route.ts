import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import type { Destination } from './places'

export type Route = Destination & {
  answer?: string
  workSite?: { roomId: string; instanceId: string }
}
let pending: { next: Route; profile?: string | null } | undefined
const event = 'yang:office:visit'
export function openInOffice(next: Route) {
  const work = next.workSite || next.entry?.workOrderId
  pending = { next, profile: work ? useAppStore.getState().activeOrcaProfileId : undefined }
  window.dispatchEvent(new Event(event))
}
export function onOfficeVisit(callback: (next: Route) => void, siteReady = true) {
  const take = () => {
    if (!pending) {
      return
    }
    const { next, profile } = pending
    if (
      profile !== undefined &&
      (!profile || profile !== useAppStore.getState().activeOrcaProfileId)
    ) {
      pending = undefined
      toast.info('当前公司已变化，请回原群核对。')
      return
    }
    if (next.workSite && !siteReady) {
      return
    }
    pending = undefined
    callback(next)
  }
  window.addEventListener(event, take)
  take()
  return () => window.removeEventListener(event, take)
}

export function useDeskEscape(
  enabled: boolean,
  close: () => void,
  root: RefObject<HTMLElement | null>,
  room: string,
  current: Destination
) {
  // Only a keyboard visit from the archive book can request a return. The desk
  // replaces the room, so remember the physical spot, never the detached button.
  const origin = useRef<{
    room: string
    spot: string
    profile: string
    visit?: Destination
    returning?: boolean
  } | null>(null)
  useLayoutEffect(() => {
    const from = origin.current
    if (!from) {
      return
    }
    origin.current = null
    if (from.room !== room || from.profile !== useAppStore.getState().activeOrcaProfileId) {
      return
    }
    if (!from.visit && enabled && current.desk === 'knowledge') {
      origin.current = { ...from, visit: current }
    } else if (from.returning && !current.desk && document.activeElement === document.body) {
      const buttons = root.current?.querySelectorAll<HTMLButtonElement>('button[data-spot]')
      const button = Array.from(buttons ?? []).find((b) => b.dataset.spot === from.spot)
      if (button && !button.disabled && !button.closest('[inert]')) {
        button.focus({ preventScroll: true })
      }
    }
  }, [current, enabled, room, root])
  const onBack = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.key !== 'Escape' || !enabled) {
      return
    }
    if (
      document.querySelector('[role="dialog"][data-state="open"],[role="menu"],[role="listbox"]')
    ) {
      return
    }
    if (
      event.target instanceof Element &&
      event.target.closest('input,textarea,[contenteditable="true"]')
    ) {
      return
    }
    const from = origin.current
    if (from?.visit === current) {
      from.returning = true
    }
    close()
  })
  useEffect(() => {
    const esc = (e: KeyboardEvent) => onBack(e)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return (spot: string) => {
    const profile = useAppStore.getState().activeOrcaProfileId
    origin.current = profile ? { room, profile, spot } : null
  }
}
