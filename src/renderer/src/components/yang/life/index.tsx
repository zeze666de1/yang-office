import { useState } from 'react'
import { Coffee, MessageCircle, Shuffle, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useNow } from '@/lib/window-activity/use-now'
import type { Person } from '../scene/layout'
import GrowthPortrait from '../growth/Portrait'
import type { Growth } from '../growth/profile'
import { useOfficeInbox } from '../chat/inbox-store'
import { LeisureControl } from '../engines/Leisure'
import { changeLife, useLifePreferences } from './preferences'
import { chessScene, gossip, lifeAt, voice } from './stories'

type Props = {
  people: Person[]
  onPerson: (id: string) => void
  expanded?: boolean
  growth?: ReadonlyMap<string, Growth>
  onProfile?: (id: string) => void
  onProject?: (id: string) => void
}
type Topic = 'talk' | 'chess' | 'interview' | 'settings'

function Aside({
  person,
  text,
  onPerson,
  growth
}: Pick<Props, 'onPerson' | 'growth'> & { person: Person; text: string }) {
  const card = growth?.get(person.id)
  return (
    <div className="flex items-start gap-2">
      <Button
        size="icon-sm"
        variant="secondary"
        aria-label={`单聊 ${person.name}`}
        onClick={() => onPerson(person.id)}
      >
        <GrowthPortrait person={person} growth={card} className="size-8" />
      </Button>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <strong className="truncate text-foreground">{person.name}</strong>
          <span className="shrink-0">{card?.mood ?? voice(person)[0]}</span>
        </div>
        <p className="mt-1 rounded-lg rounded-tl-none bg-muted px-2.5 py-1.5 text-sm">{text}</p>
      </div>
    </div>
  )
}

export default function LifeCorner({
  people,
  onPerson,
  growth,
  expanded = false,
  onProfile,
  onProject
}: Props) {
  const prefs = useLifePreferences()
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState<Topic>('talk')
  const [joined, setJoined] = useState<false | 'agree' | 'disagree'>(false)
  const { requests } = useOfficeInbox()
  const cadence = prefs.tempo === 'calm' ? 12000 : 6000
  const chatting = open || expanded
  const now = useNow(cadence, !prefs.quiet && people.length > 0)
  const live = Math.floor(now / (4 * cadence))
  const [pinned, setPinned] = useState(live)
  const { day, available, urgent: waiting, chess } = lifeAt(people, prefs, now)
  const urgent = waiting || requests.length > 0
  if (!people.length) {
    return expanded ? (
      <div className="p-4">
        <LeisureControl />
        <p className="text-sm text-muted-foreground">茶水间还没人，先请同事入职吧。</p>
      </div>
    ) : null
  }
  const clock = new Date(now)
  const lunch =
    clock.getHours() === 12 && clock.getMinutes() === 0 && clock.getSeconds() < 24 && !!chess
  const active = topic === 'chess' && !chess ? 'talk' : topic
  const showTable = chatting ? active === 'chess' : lunch
  const scene =
    showTable && chess
      ? chessScene(chess)
      : available.length
        ? gossip(available, chatting ? pinned : live, growth)
        : null
  const quiet = prefs.quiet || urgent || !scene
  const [, , , , question, answer] = scene ? voice(scene.first) : []
  const beat = Math.floor(now / cadence) % 4
  const speaker = beat === 1 && scene?.other ? scene.other : scene?.first
  const preview = urgent
    ? '工作来信优先，歇会儿'
    : prefs.quiet
      ? '已静音'
      : !scene
        ? '等大家有空再聊'
        : beat === 1 && scene.other
          ? scene.reply
          : beat >= 2
            ? scene.ending
            : scene.text
  const pick = (tab: Topic) => {
    setTopic(tab)
    setJoined(false)
  }
  const play = (rule: 'touch' | 'undo') => {
    if (!chess) {
      return
    }
    changeLife((previous) =>
      previous.chess?.day === day
        ? previous
        : {
            ...previous,
            chess: { day, players: [chess.first.id, chess.other.id], rule }
          }
    )
  }
  const direct = (id: string) => {
    setOpen(false)
    onPerson(id)
  }
  const body = (
    <>
      {expanded && <LeisureControl />}
      <header className="flex items-center gap-2">
        <Coffee className="size-4" />
        <strong className="text-sm">茶水间</strong>
        <span className="ml-auto text-xs text-muted-foreground">
          小剧场 · 闲聊不发送，不耗模型用量
        </span>
      </header>
      {prefs.temporary && (
        <p className="text-xs text-muted-foreground">这次选择只在当前窗口保留。</p>
      )}
      <div className="flex flex-wrap gap-1">
        {(
          [
            ['talk', '听一耳朵'],
            ['interview', '采访一下'],
            ['chess', chess?.sequel ? '棋局续集' : '午休下棋'],
            ['settings', '谁来唠']
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            size="xs"
            variant={active === id ? 'secondary' : 'ghost'}
            aria-pressed={active === id}
            disabled={id !== 'settings' && (quiet || (id === 'chess' && !chess))}
            onClick={() => pick(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      {quiet && <p className="text-sm">{preview}</p>}
      {active === 'settings' || quiet || !scene ? (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            只管闲聊。真实提问、工作提醒和交付照常出现。
          </p>
          <div className="flex flex-wrap gap-1 py-1">
            {(
              [
                ['regular', '热闹点'],
                ['calm', '慢慢聊']
              ] as const
            ).map(([tempo, label]) => (
              <Button
                size="xs"
                key={tempo}
                variant={
                  !prefs.quiet && (prefs.tempo ?? 'regular') === tempo ? 'secondary' : 'outline'
                }
                aria-pressed={!prefs.quiet && (prefs.tempo ?? 'regular') === tempo}
                onClick={() => changeLife((p) => ({ ...p, quiet: false, tempo }))}
              >
                {label}
              </Button>
            ))}
            <Button
              size="xs"
              aria-pressed={prefs.quiet}
              variant={prefs.quiet ? 'secondary' : 'outline'}
              onClick={() => changeLife((p) => ({ ...p, quiet: true }))}
            >
              全楼静音
            </Button>
          </div>
          {people.map((p) => {
            const silent = prefs.muted.includes(p.id)
            return (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="truncate text-sm">{p.name}</span>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={`${silent ? '解除静音' : '静音'} ${p.name}`}
                  onClick={() =>
                    changeLife((prev) => ({
                      ...prev,
                      muted: prev.muted.includes(p.id)
                        ? prev.muted.filter((id) => id !== p.id)
                        : [...prev.muted, p.id]
                    }))
                  }
                >
                  {silent ? <VolumeX /> : <Volume2 />}
                  {silent ? '解除静音' : '静音'}
                </Button>
              </div>
            )
          })}
        </div>
      ) : (
        <>
          {active === 'interview' ? (
            <>
              <p className="text-sm">你问「{question}」</p>
              <Aside growth={growth} person={scene.first} text={answer ?? ''} onPerson={direct} />
            </>
          ) : (
            <>
              <Aside growth={growth} person={scene.first} text={scene.text} onPerson={direct} />
              {scene.other && (
                <Aside growth={growth} person={scene.other} text={scene.reply} onPerson={direct} />
              )}
              {active === 'chess' && chess && !chess.rule ? (
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  插一句
                  <Button size="xs" variant="outline" onClick={() => play('touch')}>
                    碰了就得走
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => play('undo')}>
                    这回让他悔一步
                  </Button>
                </div>
              ) : joined || active === 'chess' ? (
                <Aside
                  growth={growth}
                  person={scene.first}
                  text={
                    joined === 'disagree' && scene.disagreement ? scene.disagreement : scene.ending
                  }
                  onPerson={direct}
                />
              ) : (
                <div className="flex flex-wrap gap-1">
                  <Button size="xs" variant="outline" onClick={() => setJoined('agree')}>
                    我插一句「然后呢？」
                  </Button>
                  {scene.disagreement && (
                    <Button variant="outline" size="xs" onClick={() => setJoined('disagree')}>
                      我有别的想法
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
          <div className="flex flex-wrap justify-end gap-1">
            {active !== 'chess' && available.length > 1 && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setPinned((i) => i + 1)
                  setJoined(false)
                }}
              >
                <Shuffle />
                换位同事
              </Button>
            )}
            {active === 'talk' && scene.roomId && onProject && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setOpen(false)
                  if (scene.roomId) {
                    onProject(scene.roomId)
                  }
                }}
              >
                回原群看看
              </Button>
            )}
            {onProfile && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setOpen(false)
                  onProfile(scene.first.id)
                }}
              >
                翻工牌
              </Button>
            )}
            <Button size="xs" variant="outline" onClick={() => direct(scene.first.id)}>
              <MessageCircle />
              去单聊
            </Button>
          </div>
        </>
      )}
    </>
  )
  if (expanded) {
    return (
      <section
        aria-label="茶水间"
        className="scrollbar-sleek min-h-0 min-w-0 flex-1 overflow-y-auto p-3"
      >
        <div className="mx-auto max-w-2xl space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-xs">
          {body}
        </div>
      </section>
    )
  }
  return (
    <section
      className="flex min-w-0 shrink-0 items-center gap-1 border-t bg-card px-2 py-1 text-card-foreground"
      aria-label="茶水间 · 办公室彩蛋"
    >
      <Popover
        open={open}
        onOpenChange={(value) => {
          if (value) {
            setPinned(live)
            pick(quiet ? 'settings' : lunch ? 'chess' : 'talk')
          }
          setOpen(value)
        }}
      >
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="min-w-0 flex-1 justify-start"
            aria-label="打开茶水间，办公室彩蛋"
          >
            <Coffee />
            <span className="shrink-0 text-xs text-muted-foreground">办公室彩蛋</span>
            <span className="truncate">
              {!quiet && speaker && <strong>{speaker.name}　</strong>}
              {preview}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="top"
          wheelScroll
          aria-label="茶水间"
          className="w-[min(25rem,calc(100vw-1rem))]"
        >
          <div className="scrollbar-sleek max-h-[min(75vh,var(--radix-popover-content-available-height))] space-y-3 overflow-y-auto p-3">
            {body}
          </div>
        </PopoverContent>
      </Popover>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={prefs.quiet ? '恢复办公室彩蛋' : '静音办公室彩蛋'}
        onClick={() => changeLife((previous) => ({ ...previous, quiet: !previous.quiet }))}
      >
        {prefs.quiet ? <VolumeX /> : <Volume2 />}
      </Button>
    </section>
  )
}
