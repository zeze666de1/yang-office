import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Delivery } from '../../../../../shared/yang-deliveries'
const key = 'yang.office.visit.v1'
type Preferences = {
  name: string
  room: string
  quick: boolean
  motorDisplay: boolean
  seen: number
  opened: string[]
}
const initial: Preferences = {
  name: '杨氏集团',
  room: 'boss',
  quick: false,
  motorDisplay: true,
  seen: 0,
  opened: []
}
function read(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return {
      name:
        typeof saved?.name === 'string' && saved.name.trim()
          ? saved.name.trim().slice(0, 32)
          : initial.name,
      room: typeof saved?.room === 'string' ? saved.room : initial.room,
      quick: saved?.quick === true,
      motorDisplay: saved?.motorDisplay !== false,
      seen: Number.isFinite(saved?.seen) ? saved.seen : 0,
      opened: Array.isArray(saved?.opened)
        ? saved.opened.filter((id: unknown) => typeof id === 'string')
        : []
    }
  } catch {
    return initial
  }
}
let current = read()
const listeners = new Set<() => void>()
function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
export function useBuilding() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => initial
  )
}
export function setBuilding(change: Partial<Preferences>) {
  current = { ...current, ...change }
  try {
    localStorage.setItem(key, JSON.stringify(current))
  } catch {
    /* Keep UI choices for this session. */
  }
  for (const cb of listeners) {
    cb()
  }
}

export function openDeliveryNotice({ id, recorded }: Pick<Delivery, 'id' | 'recorded'>) {
  if (recorded > current.seen && !current.opened.includes(id)) {
    setBuilding({ opened: [...current.opened, id] })
  }
}

function observeDeliveryTitles(root: HTMLDivElement, observer: IntersectionObserver) {
  function syncVisibility() {
    observer.disconnect()
    if (!document.hidden) {
      root.querySelectorAll('[data-delivery-name]').forEach((el) => observer.observe(el))
    }
  }
  syncVisibility()
  document.addEventListener('visibilitychange', syncVisibility)
  return () => {
    document.removeEventListener('visibilitychange', syncVisibility)
    observer.disconnect()
  }
}

// null means still loading. Even an empty first response fixes this visit's scope.
export function useDeliveryTitles(rows: Delivery[] | null, visible: Delivery[], itemId?: string) {
  const list = useRef<HTMLDivElement>(null)
  const [initialRows, remember] = useState(rows)
  if (initialRows === null && rows !== null) {
    remember(rows)
  }
  const initialBatch = rows === initialRows
  // Filtered arrays are recreated on render. Reobserve only when the rendered keys change.
  const titleKeys = visible.length ? JSON.stringify(visible.map((r) => r.id)) : ''
  useEffect(() => {
    const root = list.current
    if (!root || !initialRows) {
      return
    }
    const unread = () =>
      initialRows.filter((r) => r.recorded > current.seen && !current.opened.includes(r.id))
    if (itemId) {
      // The routed item may have been absent when YangOffice handled the deep link.
      const target = initialRows.find((r) => r.id === itemId)
      if (target) {
        openDeliveryNotice(target)
      }
      return
    }
    if (!titleKeys || !unread().length || typeof IntersectionObserver === 'undefined') {
      return
    }
    let active = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active) {
          return
        }
        const shown = new Set<string>()
        for (const { target, isIntersecting, intersectionRatio } of entries) {
          if (!isIntersecting || intersectionRatio < 1 || !root.contains(target)) {
            continue
          }
          const id = target.getAttribute('data-delivery-name')
          const box = target.getBoundingClientRect()
          if (
            id &&
            target.contains(
              document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            )
          ) {
            shown.add(id)
          }
        }
        const pending = unread()
        const ids = pending.filter((r) => shown.has(r.id)).map((r) => r.id)
        if (ids.length && !document.hidden) {
          if (ids.length === pending.length && initialBatch) {
            // recorded is integer milliseconds. Keep the newest millisecond keyed by ID
            // so a later arrival sharing that timestamp still has its own reminder.
            const latest = Math.max(...initialRows.map((r) => r.recorded))
            const opened = initialRows.filter((r) => r.recorded === latest).map((r) => r.id)
            setBuilding({ seen: latest - 1, opened })
          } else {
            setBuilding({ opened: [...current.opened, ...ids] })
          }
        }
      },
      { threshold: 1 }
    )
    const stop = observeDeliveryTitles(root, observer)
    return () => {
      active = false
      stop()
    }
  }, [initialRows, initialBatch, titleKeys, itemId])
  return list
}
