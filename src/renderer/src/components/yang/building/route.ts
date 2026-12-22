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
