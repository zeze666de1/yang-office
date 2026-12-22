import { useState } from 'react'
import { useBotItems } from '@/components/bots/items/use-bot-items'
import { useHostBots } from '@/lib/bot-catalog'
import { useNow } from '@/lib/window-activity/use-now'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { botItemGroupOf } from '../../../../../shared/bots/bot-item-groups'
import type { Bot } from '../../../../../shared/bot-types'
import { ItemSheet } from '../chat/ItemSheet'
import { GameArt } from '../illustration'
import type { OfficePerson } from '../company/roster'

export function ItemLetters({ people }: { people: OfficePerson[] }) {
  const bots = useHostBots(LOCAL_EXECUTION_HOST_ID, people.length > 0)
  return people.map((p) => (
    <Pending key={p.id} name={p.name} bot={bots.find((b) => b.id === p.id) ?? null} />
  ))
}

function Pending({ name, bot }: { name: string; bot: Bot | null }) {
  const now = useNow(30_000)
  const { read, refreshFailed } = useBotItems(bot)
  const [selected, setSelected] = useState<string | null>(null)
  const rows = read?.items.filter((i) => botItemGroupOf(i, null, now) === 'needs_you')
  if (!bot) {
    return <p role="status">{name} · 正在找原事项…</p>
  }
  return (
    <>
      {!rows?.length && (
        <button
          className="ga-press yo-contact w-full text-left"
          type="button"
          onClick={() => setSelected('')}
        >
          <GameArt name="mail" size={28} />
          {name} · {refreshFailed ? '重新核对事项' : '查看原事项'}
        </button>
      )}
      {rows?.map((item) => (
        <button
          key={item.uid}
          type="button"
          className="ga-scroll ga-press flex w-full items-center gap-2 p-3 text-left"
          onClick={() => setSelected(item.uid)}
        >
          <GameArt name="answer" size={32} />
          <span className="min-w-0 flex-1">
            <b className="block truncate">
              {name} · {item.title}
            </b>
            <span className="mt-1 line-clamp-3 text-xs text-muted-foreground">
              {item.question?.decisions?.[0]?.question ||
                item.question?.gist ||
                item.question?.text}
            </span>
          </span>
          <span className="text-xs font-semibold">打开事项</span>
        </button>
      ))}
      {selected !== null && (
        <ItemSheet person={bot} item={selected} close={() => setSelected(null)} />
      )}
    </>
  )
}
