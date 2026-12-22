import { useState } from 'react'
import { Backpack } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkshopPins } from '../workshop/preferences'
import { useWorkshopItems } from '../workshop/use-workshop'
import type { Growth } from './profile'

function ToolHistory({
  card,
  room,
  onProject
}: {
  card: Growth
  room?: string
  onProject: (id: string) => void
}) {
  const { items, loading, problems, refresh, bot, main } = useWorkshopItems(card.id, room, true)
  const shortcuts = useWorkshopPins(card.id)
  const unresolved = items.filter(
    (item) =>
      item.needsOwner &&
      shortcuts.some((shortcut) => shortcut.id === item.id) &&
      (!item.personId || item.personId === card.id)
  )
  const records = items.flatMap((item) => {
    if (item.kind === '发现') {
      return []
    }
    const history =
      item.history?.filter(
        (entry) => entry.turn.botId === card.id && (!room || room === entry.room)
      ) ?? []
    const own = history.filter(
      (entry) => entry.trial || entry.calls.some((call) => call.server === item.server)
    )
    if (!own.length) {
      return []
    }
    const calls = own.filter(
      (entry) =>
        item.called &&
        item.server &&
        entry.calls.some((c) => c.server === item.server && c.status === '完成')
    )
    const candidates = calls.length ? calls : own
    const linked = candidates.find((entry) =>
      entry.files.some((file) => file.person === card.id && file.adopted != null)
    )
    const receipt = linked ?? candidates[0]
    const adopted = !!linked
    return [
      {
        id: item.id,
        title: item.title,
        room: receipt.room,
        invoked: calls.length > 0,
        adopted,
        trial: receipt.trial
      }
    ]
  })
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        <h4 className="mr-auto font-semibold">试用和调用</h4>
        <Button variant="ghost" size="xs" onClick={refresh}>
          刷新回执
        </Button>
      </div>
      {loading && (
        <p role="status" className="text-xs text-muted-foreground">
          翻找本人试用记录…
        </p>
      )}
      {problems.length > 0 && (
        <p role="status" className="text-xs text-muted-foreground">
          部分装备或回执未读全，去装备间核对。
        </p>
      )}
      {unresolved.map((item) => (
        <p key={item.id} className="break-all text-xs text-muted-foreground">
          常用项待处理 · {item.title} · {item.detail}
        </p>
      ))}
      {!loading && !records.length && (
        <p className="text-xs text-muted-foreground">
          {bot?.id !== card.id
            ? '未定位到本人的工位。'
            : !room && !main
              ? '未定位到总办群。'
              : '在已读回合中还没有发现本人的试用或调用记录。'}
        </p>
      )}
      {records.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-1 border-t pt-2">
          <div className="mr-auto min-w-0 basis-44 break-all">
            <b className="font-medium">{r.title}</b>
            <p className="text-xs text-muted-foreground">
              {r.invoked ? '调用完成' : r.trial ? '试用有记录，调用待核' : '调用未确认完成'}
              {r.adopted ? ' · 同回合有采用件' : ''}
            </p>
          </div>
          {card.rooms.some((entry) => entry.id === r.room) && (
            <Button variant="link" size="xs" onClick={() => onProject(r.room)}>
              看原群
            </Button>
          )}
        </div>
      ))}
    </section>
  )
}

export function Gear({
  card,
  onTools,
  onProject
}: {
  card: Growth
  onTools?: (id: string) => void
  onProject: (id: string) => void
}) {
  const pins = useWorkshopPins(card.id)
  const [selected, setSelected] = useState<string>()
  const room = card.rooms.find((r) => r.id === selected) ?? card.rooms[0]
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="mr-auto font-semibold">常用快捷项</h4>
          {onTools && (
            <Button variant="outline" size="sm" onClick={() => onTools(card.id)}>
              <Backpack />
              去装备间
            </Button>
          )}
        </div>
        {pins.length ? (
          <div className="flex flex-wrap gap-1">
            {pins.map((pin) => (
              <span className="rounded-md bg-muted px-2 py-1 text-xs break-all" key={pin.id}>
                {pin.title}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">还没钉上常用工具。去装备间挑一件吧。</p>
        )}
        <p className="text-xs text-muted-foreground">
          快捷项方便下次找。调用是否完成，看原群的执行回执。
        </p>
      </section>
      {card.rooms.length > 0 && (
        <div
          role="group"
          aria-label="核对工具记录的项目"
          className="scrollbar-sleek flex gap-1 overflow-x-auto pb-1"
        >
          {card.rooms.map((r) => (
            <Button
              key={r.id}
              variant={room?.id === r.id ? 'secondary' : 'ghost'}
              aria-pressed={room?.id === r.id}
              size="xs"
              onClick={() => setSelected(r.id)}
            >
              {r.name}
            </Button>
          ))}
        </div>
      )}
      {card.seated ? (
        <ToolHistory card={card} room={room?.id} onProject={onProject} />
      ) : (
        <p className="text-xs text-muted-foreground">
          这位同事已离席。原群回执仍可从「交情」查看。
        </p>
      )}
    </div>
  )
}
