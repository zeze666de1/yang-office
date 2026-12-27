import { useState } from 'react'
import { Backpack } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { setShortcut, useWorkshopPins } from '../workshop/preferences'
import { useWorkshopItems } from '../workshop/use-workshop'
import { toolRecords } from '../workshop/improvement'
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
  const [notice, report] = useState('')
  const records = items.flatMap((item) => {
    if (item.kind === '发现') {
      return []
    }
    const own = toolRecords(item, card.id).filter(
      (entry) =>
        (!room || room === entry.room) &&
        (entry.trial || (item.server && entry.calls.some((call) => call.server === item.server)))
    )
    const receipt = own[0]
    if (!receipt) {
      return []
    }
    const linked = own.find((entry) =>
      entry.files.some((file) => file.person === card.id && file.adopted != null)
    )
    // Keep the latest outcome separate from older adoptions, even when the tool used to work.
    const calls = receipt.calls.filter((call) => item.server && call.server === item.server)
    const states = new Set(
      calls.map((call) =>
        call.status === '完成' && !item.called ? '调用待核' : `调用${call.status}`
      )
    )
    if (receipt.turn.error || receipt.turn.outcome === 'failure') {
      states.add('回合失败')
    }
    return [
      {
        id: item.id,
        title: item.title,
        source: item.source,
        detail: item.detail,
        operation: receipt.turn.operationId,
        room: receipt.room,
        status:
          [...states].join(' · ') || (receipt.trial ? '试用有记录，调用待核' : '调用未确认完成'),
        adopted: linked?.turn.operationId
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
      {shortcuts.map((shortcut) => {
        const item = items.find(
          (r) => r.id === shortcut.id && (!r.personId || r.personId === card.id)
        )
        return (
          <div key={shortcut.id} className="flex items-center gap-1 break-all text-xs">
            <div className="mr-auto">
              <b>{shortcut.title}</b>
              <p className="text-muted-foreground">
                {item
                  ? [item.source, item.detail, item.needsOwner && '需本人处理']
                      .filter(Boolean)
                      .join(' · ')
                  : loading
                    ? '正在核对来源'
                    : '当前清单未找到，加载状态待核'}
              </p>
            </div>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                const saved = setShortcut(card.id, shortcut, null)
                report(saved ? '已从本人常用项移除，工具仍保留。' : '仅本次取下，未能保存。')
              }}
            >
              取下快捷项
            </Button>
          </div>
        )
      })}
      {notice && <p role="status">{notice}</p>}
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
              {r.source} · {r.detail} · 最近回合 {r.operation}
            </p>
            <p className="text-xs text-muted-foreground">
              {r.status}
              {r.adopted === r.operation && ' · 同回合有采用件'}
            </p>
            {r.adopted && r.adopted !== r.operation && (
              <p className="text-xs text-muted-foreground">此前有采用件 · 回合 {r.adopted}</p>
            )}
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
