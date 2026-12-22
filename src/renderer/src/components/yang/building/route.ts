import { useEffect, useEffectEvent } from 'react'
import type { Destination } from './places'
type Route = Destination & { answer?: string }
let pending: Route | undefined
const event = 'yang:office:visit'
export function openInOffice(next: Route) {
  pending = next
  window.dispatchEvent(new Event(event))
}
export function onOfficeVisit(callback: (next: Route) => void) {
  const take = () => {
    if (!pending) {
      return
    }
    const next = pending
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
