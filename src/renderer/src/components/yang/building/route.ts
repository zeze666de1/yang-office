import { useEffect, useEffectEvent } from 'react'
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

export function useDeskEscape(enabled: boolean, close: () => void) {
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
    close()
  })
  useEffect(() => {
    const esc = (e: KeyboardEvent) => onBack(e)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
}
