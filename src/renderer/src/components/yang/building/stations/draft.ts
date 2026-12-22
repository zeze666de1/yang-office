import { create } from 'zustand'
import type { NativeChatNoteMark } from '@/components/native-chat/media/notes/native-chat-media-notes'
import type { Clip } from './editions'
import type { Reading } from './Quality'
import type { Rehearsal } from './Service'

type Fields = {
  notes: { lead?: string; text: string; tags: string[]; clips: Clip[]; files: string[] }
  left: Reading
  right: Reading
  finding: string
  question: string
  guide: string
  slides: string
  lines: Rehearsal
  index: number
  primary: string
  prior: string
  mark: NativeChatNoteMark | undefined
  part: string
  planned: string
  actual: string
  status: string
}

export type DeskKey = { station: string; room: string }
type Draft = DeskKey & { fields: Partial<Fields> }
// In-window work in progress only. The original composer takes over on handoff.
const useDrafts = create<Map<string, Draft>>(() => new Map())
const keyFor = ({ station, room }: DeskKey) => JSON.stringify([station, room])

export function latestTopic(station: string) {
  return [...useDrafts.getState().values()].findLast((entry) => entry.station === station)?.room
}

export function clearAfterHandoff(scope: DeskKey) {
  const key = keyFor(scope)
  const previous = useDrafts.getState().get(key)
  return () => {
    const all = useDrafts.getState()
    if (previous && all.get(key) === previous) {
      const next = new Map(all)
      next.delete(key)
      useDrafts.setState(next, true)
    }
  }
}

export function useDeskField<K extends keyof Fields>(
  scope: DeskKey,
  field: K,
  initial: Fields[K]
): [Fields[K], (value: Fields[K]) => void] {
  const key = keyFor(scope)
  const current = useDrafts((all) => all.get(key)?.fields[field])
  return [
    current ?? initial,
    (value) => {
      const next = new Map(useDrafts.getState())
      const fields = { ...next.get(key)?.fields, [field]: value }
      next.delete(key)
      next.set(key, { ...scope, fields })
      useDrafts.setState(next, true)
    }
  ]
}
