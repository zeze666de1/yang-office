import { useSyncExternalStore } from 'react'
import {
  DirectorySchema,
  emptyDirectory,
  type Directory
} from '../../../../../shared/yang-company/directory'

const key = 'yang.office.company.v1'
const changes = new Set<() => void>()
type Snapshot = { raw: string | null; directory: Directory; problem?: string }
let cached: Snapshot | undefined
const blocked: Snapshot = {
  raw: null,
  directory: emptyDirectory(),
  problem: '本机存储不可用，暂时只能查看原生名册。'
}

function snapshot(): Snapshot {
  try {
    const raw = window.localStorage.getItem(key)
    if (cached?.raw === raw) {
      return cached
    }
    if (raw === null) {
      cached = { raw, directory: emptyDirectory() }
    } else {
      try {
        cached = { raw, directory: DirectorySchema.parse(JSON.parse(raw)) }
      } catch {
        cached = {
          raw,
          directory: emptyDirectory(),
          problem: '组织资料格式异常，保留了原记录，暂停覆盖。'
        }
      }
    }
    return cached
  } catch {
    return blocked
  }
}

function publish(): void {
  for (const listener of changes) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  const onChange = (e: StorageEvent): void => {
    if (e.key === key || e.key === null) {
      listener()
    }
  }
  window.addEventListener('storage', onChange)
  changes.add(listener)
  return () => {
    changes.delete(listener)
    window.removeEventListener('storage', onChange)
  }
}

export function useDirectory() {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function currentDirectory(): Directory {
  return snapshot().directory
}

export async function restoreDirectory(): Promise<void> {
  const initial = snapshot()
  if (initial.raw !== null || initial.problem) {
    return
  }
  const imported = await window.api.yangDirectory?.()
  if (imported && snapshot() === initial) {
    commitDirectory(initial.directory, imported)
  }
}

export function commitDirectory(before: Directory, next: Directory): void {
  const current = snapshot()
  if (current.problem) {
    throw new Error(current.problem)
  }
  if (current.directory !== before) {
    throw new Error('另一处已更新资料，请重新打开后核对。')
  }
  const result = DirectorySchema.safeParse(next)
  if (!result.success) {
    throw new Error('资料格式或长度有误，请核对名称和项目资料。')
  }
  const raw = JSON.stringify(result.data)
  try {
    window.localStorage.setItem(key, raw)
  } catch {
    throw new Error('本机存储不可写，改动尚未保存。')
  }
  publish()
  if (snapshot().raw !== raw) {
    throw new Error('未能核实已保存的版本，请重新核对。')
  }
}
