import { useId, useLayoutEffect, useState, type RefObject } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useNow } from '@/lib/window-activity/use-now'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { GameArt } from '../illustration'
import type { Place, Desk, Navigate } from './places'

const tabs = [
  ['chat', '聊两句', 'chat'],
  ['company', '组队开工', 'group'],
  ['growth', '工牌册', 'people'],
  ['knowledge', '翻档案', 'book'],
  ['gear', '装备间', 'gear'],
  ['engines', '换引擎', 'engine'],
  ['delivery', '来拿成品', 'bag']
] as const

const guide: Partial<Record<Desk, string>> = {
  history: 'knowledge',
  gallery: 'delivery',
  wiring: 'gear',
  discovery: 'gear',
  bench: 'company',
  life: 'growth'
}

function Clock() {
  const time = new Date(useNow(30_000))
  return (
    <time className="yo-time tabular-nums">
      <GameArt name="clock" size={22} />
      {time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
    </time>
  )
}

type Props = {
  nameRef: RefObject<HTMLButtonElement | null>
  name: string
  place: Place
  desk?: Desk
  home: () => void
  go: Navigate
  close: () => void
  count: number
}

export default function TopBar({ nameRef, name, place, desk, home, go, close, count }: Props) {
  const selected = desk && (guide[desk] ?? desk)
  const [expanded, setExpanded] = useState(true)
  const id = useId()
  const toggle = expanded ? '收起快捷栏' : '展开快捷栏'
  // The HUD mounts once per office page. Sonner lives outside it on document.body.
  useLayoutEffect(() => {
    document.body.toggleAttribute('data-yang-office', true)
    return () => document.body.removeAttribute('data-yang-office')
  }, [])
  return (
    <header className="yo-top" data-expanded={expanded}>
      <div className="yo-signboard ga-bar">
        <button
          type="button"
          ref={nameRef}
          className="yo-brand"
          onClick={() => home()}
          aria-label={`${name} · 回我的办公室`}
          title={`${name} · 回我的办公室`}
        >
          <GameArt name="home" size={32} />
          <span className="truncate">{name}</span>
        </button>
        <button
          type="button"
          className="yo-stop"
          onClick={() => go('elevator')}
          aria-label="打开电梯"
          aria-describedby={place.parent ? `${id}-room` : undefined}
          aria-haspopup="dialog"
          title={`${place.level} · ${place.title} · 打开电梯`}
        >
          <GameArt name="lift" size={26} />
          <span className="yo-level">{place.level}</span>
          <b className="truncate">
            {place.parent ? `${place.parent.title} · 总监室` : place.title}
          </b>
          {place.parent && (
            <span id={`${id}-room`} className="sr-only">
              {place.level} · {place.title}
            </span>
          )}
        </button>
      </div>
      {desk && (
        <Button
          size="sm"
          variant="ghost"
          surface="office-return"
          onClick={close}
          aria-label="回房间"
        >
          <GameArt name="back" size={24} />
          <span>回房间</span>
        </Button>
      )}
      <nav id={id} className="yo-shortcuts ga-bar" aria-label="办公楼" hidden={!expanded}>
        {tabs.map(([key, title, icon]) => (
          <Button
            size="sm"
            variant="ghost"
            surface="office-press"
            key={key}
            aria-label={title}
            title={title}
            aria-pressed={selected === key}
            onClick={() => go(key)}
          >
            <GameArt className="yo-item" name={icon} size={32} />
            <span className="yo-key-label">{title}</span>
          </Button>
        ))}
      </nav>
      <div className="yo-kit ga-bar">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={toggle}
              aria-controls={id}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <ChevronUp /> : <ChevronDown />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{toggle}</TooltipContent>
        </Tooltip>
        <Clock />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              surface="office-inbox"
              onClick={() => go('phone')}
              aria-label="随身手机"
            >
              <GameArt name={count ? 'cubeMail' : 'cube'} size={36} />
              {!!count && <span className="yo-number">{count > 99 ? '99+' : count}</span>}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {count ? `随身手机 · ${count} 条提醒` : '随身手机'}
          </TooltipContent>
        </Tooltip>
        <Button
          surface="office-terminal"
          variant="ghost"
          size="sm"
          onClick={() => go('work')}
          aria-label="工作区"
          title="工作区"
        >
          <GameArt name="work" size={26} />
          <span>工作区</span>
        </Button>
      </div>
    </header>
  )
}
