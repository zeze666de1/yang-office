import type { FollowUp } from './questions'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/use-growth'
import type { Destination, Navigate, Place } from '../building/places'
import type { useRoomSignals } from '../chat/room-signals'
import { previewLine } from '../chat/preview-line'
import type { useOfficeInbox } from '../chat/inbox-store'

export type PhonePage = 'recent' | 'people' | 'letters' | 'tools' | 'news'
export type PhoneState = { page: PhonePage; answer?: string }
export type Contact = { kind: 'dm' | 'room'; id: string; question?: string; replyId?: string }
export type Screen = PhoneState | { page: 'chat'; target: Contact }

export type PhoneProps = {
  phone: PhoneState
  people: OfficePerson[]
  groups: Company['groups']
  growth: ReadonlyMap<string, Growth>
  places: Place[]
  go: Navigate
  visit: (room: Place, personId?: string) => void
  current?: Destination
  close: () => void
}

export type Signal = ReturnType<typeof useRoomSignals>[number]
export type Cube = Omit<PhoneProps, 'phone'> & {
  signals: readonly Signal[]
  rooms: readonly Signal[]
  names: ReadonlyMap<string, string>
  inbox: ReturnType<typeof useOfficeInbox>
  questions: readonly FollowUp[]
  waiting: OfficePerson[]
  fresh: ReturnType<typeof useOfficeInbox>['deliveries']
  open: (screen: Screen) => void
  back: () => void
  chat: (contact: Contact) => void
  last?: Contact
}

export function shortTime(at: number) {
  const date = new Date(at)
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

export function activeChat(current?: Destination): Contact | undefined {
  if (current?.desk !== 'chat') {
    return
  }
  if (current.direct) {
    return current.personId ? { kind: 'dm', id: current.personId } : undefined
  }
  return current.projectId ? { kind: 'room', id: current.projectId } : undefined
}

export function screenKey(screen: Screen) {
  return screen.page === 'chat'
    ? `${screen.target.kind}:${screen.target.id}${screen.target.question ?? ''}${screen.target.replyId ?? ''}`
    : screen.answer
      ? `request:${screen.answer}`
      : screen.page
}

export function advance(stack: Screen[], screen: Screen) {
  const index = stack.findIndex((r) => screenKey(r) === screenKey(screen))
  if (index !== -1) {
    return stack.slice(0, index + 1)
  }
  return [...stack.slice(-11), screen]
}

export function contactNames(growth: ReadonlyMap<string, Growth>) {
  const byName = new Map<string, Growth[]>()
  for (const p of growth.values()) {
    const match = byName.get(p.name) ?? []
    match.push(p)
    byName.set(p.name, match)
  }
  const names = new Map<string, string>()
  for (const peers of byName.values()) {
    for (const p of peers) {
      const sameDepartment = peers.filter((q) => q.department === p.department)
      const suffix = sameDepartment.length > 1 ? ` · ${sameDepartment.indexOf(p) + 1}` : ''
      names.set(p.id, peers.length > 1 ? `${p.name} · ${p.department}${suffix}` : p.name)
    }
  }
  return names
}

export function labelFor(target: Contact, cube: Pick<Cube, 'rooms' | 'names'>) {
  return target.kind === 'dm'
    ? cube.names.get(target.id)
    : cube.rooms.find((s) => s.room === target.id)?.title
}

// Group.latest may belong to a thread. Do not attribute it to the main room.
export function recentRooms({ signals, groups }: Pick<Cube, 'signals' | 'groups'>) {
  const byId = new Map(signals.map((s) => [s.room, s]))
  const rooms = groups.flatMap((g) =>
    [g, ...(g.threads ?? [])].map((r): Signal => {
      const room = byId.get(r.id)
      if (room?.group === g.id) {
        return room
      }
      const latest = r === g && !g.threads?.length ? g.latest : undefined
      return {
        room: r.id,
        group: g.id,
        title: 'name' in r ? g.name : `${g.name} · ${r.title || '话题'}`,
        at: latest?.at ?? r.createdAt,
        by: latest ? (latest.authorName ?? '我') : '',
        text: latest ? previewLine(latest.text) : '',
        unread: false,
        working: []
      }
    })
  )
  const counts = new Map<string, number>()
  const indices = new Map<string, number>()
  for (const row of rooms) {
    counts.set(row.title, (counts.get(row.title) ?? 0) + 1)
  }
  return rooms
    .map((row) => {
      if (counts.get(row.title) === 1) {
        return row
      }
      const index = (indices.get(row.title) ?? 0) + 1
      indices.set(row.title, index)
      return { ...row, title: `${row.title} · ${index}` }
    })
    .sort((a, b) => Number(b.unread) - Number(a.unread) || b.at - a.at)
}

export function toDesk(go: Navigate, target: Contact) {
  if (target.kind === 'dm') {
    go('call', { personId: target.id, direct: true })
  } else {
    go('group', { projectId: target.id, direct: false })
  }
}

export function canUseKeys(event: KeyboardEvent) {
  const node = event.target instanceof Element ? event.target : null
  return (
    !event.isComposing &&
    !event.defaultPrevented &&
    !event.repeat &&
    !node?.closest(
      'input, textarea, [contenteditable=true], [role=combobox], [role=textbox], [role=menu], [role=listbox]'
    ) &&
    !document.querySelector(
      '[role=menu][data-state=open], [role=listbox], [data-slot=popover-content]'
    )
  )
}

export function matches(search: string) {
  const query = search.trim().toLocaleLowerCase()
  return (label: string) => label.toLocaleLowerCase().includes(query)
}
