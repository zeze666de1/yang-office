import { useSyncExternalStore } from 'react'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { companyKey } from '../company/profile-key'
import { emptySpace, spaceSchema } from './schema'
import { previewSpace } from './layout'
import { loadSeats, serializeSeats } from './reservations'
import type { Space, SpaceEdit, SpaceResult } from './types'

const key = 'yang.office.space.v1'
const seatKey = 'yang.office.seats.v1'
const listeners = new Set<() => void>()
type Snapshot = {
  key: string
  raw: string | null
  value: Space
  past: Space[]
  future: Space[]
  problem?: string
  seatData?: string | null
}
let current: Snapshot | undefined
const unavailable: Snapshot = {
  key: '',
  raw: null,
  value: emptySpace(),
  past: [],
  future: [],
  problem: '本机布置存储不可用，暂时只能预览。'
}

function readHistory(input: unknown) {
  if (!Array.isArray(input)) {
    return []
  }
  return input.slice(-20).flatMap((row) => {
    const parsed = spaceSchema.safeParse(row)
    return parsed.success ? [parsed.data] : []
  })
}

function snapshot(): Snapshot {
  let storage
  let raw
  try {
    storage = companyKey(key)
    raw = window.localStorage.getItem(storage)
  } catch {
    return unavailable
  }
  if (current && current.key === storage && current.raw === raw) {
    return current
  }
  const next: Snapshot = { key: storage, raw, value: emptySpace(), past: [], future: [] }
  if (raw !== null) {
    try {
      const saved = JSON.parse(raw)
      next.value = spaceSchema.parse(saved.value ?? saved)
      next.past = readHistory(saved.past)
      next.future = readHistory(saved.future)
    } catch {
      next.problem = '未能读取这版布置。已保留原档，暂时显示默认房间。'
    }
  }
  try {
    const seatData = window.localStorage.getItem(companyKey(seatKey))
    if (loadSeats(next.value, seatData)) {
      next.seatData = seatData
    }
  } catch {
    // A damaged or unavailable seat cache must never replace existing records.
  }
  current = next
  return next
}

function subscribe(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key && current?.key && event.key === current.key.replace(key, seatKey)) {
      if (current.seatData !== event.newValue) {
        current = undefined
      }
      callback()
    } else if (event.key === current?.key || event.key === null) {
      callback()
    }
  }
  const stop = subscribeAppStoreKeys(['activeOrcaProfileId'], callback)
  listeners.add(callback)
  window.addEventListener('storage', onStorage)
  return () => {
    stop()
    listeners.delete(callback)
    window.removeEventListener('storage', onStorage)
  }
}

export function currentSpace(): Space {
  return snapshot().value
}

export function useSpace(): Space {
  return useSyncExternalStore(subscribe, currentSpace, currentSpace)
}

export function rememberSeats(space: Space) {
  const state = snapshot()
  if (state.value !== space || state.problem || state.seatData === undefined) {
    return
  }
  const data = serializeSeats(space)
  if (data === (state.seatData ?? '[]')) {
    return
  }
  try {
    const storage = companyKey(seatKey)
    if (window.localStorage.getItem(storage) === state.seatData) {
      window.localStorage.setItem(storage, data)
      state.seatData = data
    }
  } catch {
    // Keep this session's in-memory positions on a full disk.
  }
}

export function spaceHistory() {
  const { past, future, problem } = snapshot()
  return { canUndo: !!past.length, canRedo: !!future.length, problem }
}

function save(before: Snapshot, next: Space, past: Space[], future: Space[]): SpaceResult {
  if (before.problem) {
    return { ok: false, error: before.problem }
  }
  if (before !== snapshot()) {
    return { ok: false, error: '布置刚有变化，请重新打开核对。' }
  }
  const parsed = spaceSchema.safeParse({ ...next, revision: before.value.revision + 1 })
  if (!parsed.success) {
    return { ok: false, error: '布置数据不完整，原布局已保留。' }
  }
  const value = parsed.data
  const data = { value, past: past.slice(-20), future: future.slice(-20) }
  let raw = JSON.stringify(data)
  // Preserve the latest plan when a large office outgrows the optional undo cache.
  while (raw.length > 600_000 && (data.past.length || data.future.length)) {
    if (data.past.length >= data.future.length) {
      data.past.shift()
    } else {
      data.future.shift()
    }
    raw = JSON.stringify(data)
  }
  try {
    window.localStorage.setItem(before.key, raw)
  } catch {
    return { ok: false, error: '布置未能写入本机，请先保留草稿。' }
  }
  const after = snapshot()
  if (after.key !== before.key || after.raw !== raw) {
    return { ok: false, error: '未能核实保存结果，请重新查看房间。' }
  }
  for (const notify of listeners) {
    notify()
  }
  return { ok: true, space: after.value }
}

export function commitSpace(
  edit: SpaceEdit | readonly SpaceEdit[],
  space = currentSpace()
): SpaceResult {
  const before = snapshot()
  if (before.value !== space) {
    return { ok: false, error: '已有新布置，请重新预览。' }
  }
  const preview = previewSpace(edit, space)
  return preview.ok ? save(before, preview.space, [...before.past, space], []) : preview
}

export function undoSpace(): SpaceResult {
  const before = snapshot()
  const previous = before.past.at(-1)
  return previous
    ? save(before, previous, before.past.slice(0, -1), [...before.future, before.value])
    : { ok: false, error: '还没有可撤销的布置。' }
}

export function redoSpace(): SpaceResult {
  const before = snapshot()
  const next = before.future.at(-1)
  return next
    ? save(before, next, [...before.past, before.value], before.future.slice(0, -1))
    : { ok: false, error: '还没有可重做的布置。' }
}
