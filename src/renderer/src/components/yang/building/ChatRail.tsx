import { Button } from '@/components/ui/button'
import { badgeName } from '../company/badges'
import { GameArt } from '../illustration'
import { useRoomSignals } from '../chat/room-signals'
import { previewLine } from '../chat/preview-line'
import { useOfficeInbox } from '../chat/inbox-store'
import GrowthPortrait from '../growth/Portrait'
import { stateOf } from '../scene/layout'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/use-growth'
import { useBuilding } from './preferences'
import { roomResidents } from './tower-state'
import type { Navigate } from './places'

type Props = {
  people: OfficePerson[]
  groups: Company['groups']
  growth: ReadonlyMap<string, Growth>
  go: Navigate
  selectedPerson?: string
  selectedGroup?: string
}

export function ChatRail({ people, groups, growth, go, selectedPerson, selectedGroup }: Props) {
  const signals = useRoomSignals()
  const { requests, deliveries } = useOfficeInbox()
  const { seen, opened } = useBuilding()
  const fresh = new Set(
    deliveries.filter((d) => d.recorded > seen && !opened.includes(d.id)).map((d) => d.person)
  )
  const roster = roomResidents({ people, growth, signals, requests, fresh })
  return (
    <aside className="yo-list scrollbar-sleek min-h-0 shrink-0 space-y-1 overflow-y-auto p-2">
      <div className="flex items-center justify-between px-1 text-xs font-medium">
        <span>项目群 · {groups.length}</span>
        <Button size="xs" variant="ghost" onClick={() => go('projects')}>
          管理
        </Button>
      </div>
      {groups.map((group) => {
        const incoming = signals.find((s) => s.group === group.id && s.unread)
        const busy = signals.find((s) => s.group === group.id && s.working.length)
        const last = incoming ?? busy
        const note = incoming
          ? `${incoming.by} · ${incoming.text}`
          : busy
            ? `${busy.working.join('、')} 在忙`
            : group.latest
              ? `${group.latest.authorName ?? '我'} · ${previewLine(group.latest.text)}`
              : '说第一句'
        return (
          <button
            type="button"
            key={group.id}
            className="yo-chat-row"
            title={last ? `${last.title} · ${note}` : note}
            onClick={() => go('group', { projectId: last?.room ?? group.id })}
            aria-pressed={selectedGroup === group.id}
          >
            <GameArt
              name={incoming ? 'mail' : busy ? 'pen' : 'flag'}
              size={26}
              title={incoming ? '有新消息' : undefined}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{group.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{note}</span>
            </span>
          </button>
        )
      })}
      {!groups.length && (
        <Button size="sm" variant="outline" className="w-full" onClick={() => go('projects')}>
          建群和分工
        </Button>
      )}
      <div className="flex items-center justify-between border-t px-1 pt-2 text-xs font-medium">
        <span>同事 · {people.length}</span>
        <Button size="xs" variant="ghost" onClick={() => go('growth')}>
          工牌册
        </Button>
      </div>
      {Array.from(roster.values(), ({ person: p, growth: card, status, busy, waiting, fairy }) => (
        <button
          type="button"
          key={p.id}
          className="yo-chat-row"
          title={Array.from(new Set([badgeName(p), p.department, status, card?.mood]))
            .filter(Boolean)
            .join(' · ')}
          onClick={() => go('call', { personId: p.id })}
          aria-pressed={selectedPerson === p.id}
        >
          <span
            className="yang-face relative shrink-0"
            data-state={waiting ? 'blocked' : busy ? 'busy' : stateOf(p.status)}
          >
            <GrowthPortrait person={p} className="block size-9" growth={card} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{badgeName(p)}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {status}
              {!p.name.includes(p.department) && ` · ${p.department}`}
            </span>
          </span>
          {(waiting || fairy) && <GameArt name={waiting ? 'answer' : 'fairy'} size={19} />}
        </button>
      ))}
      {!people.length && (
        <Button size="sm" variant="outline" className="w-full" onClick={() => go('people')}>
          请同事入职
        </Button>
      )}
    </aside>
  )
}
