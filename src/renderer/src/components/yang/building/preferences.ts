import { useSyncExternalStore } from 'react'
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
