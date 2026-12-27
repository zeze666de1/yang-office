import type { ReactNode } from 'react'
import { GameArt, type GameArtName } from '../illustration'
import { cn } from '@/lib/class-names'
import { keepPhoneNavigationClear } from '../skin/chat-notifications'
import type { PhonePage, Screen } from './navigation'

export const keys = [
  ['recent', '消息', 'chat'],
  ['letters', '来信', 'mail'],
  ['people', '同事', 'people'],
  ['news', '动态', 'image'],
  ['tools', '办事', 'bag']
] as const

export function Key({
  icon,
  children,
  onClick,
  label,
  pressed,
  className,
  disabled,
  size = 22
}: {
  icon: GameArtName
  children?: ReactNode
  onClick: () => void
  label?: string
  pressed?: boolean
  className?: string
  disabled?: boolean
  size?: number
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-pressed={pressed}
      className={cn(
        'ga-press inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 py-1 text-xs font-semibold transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 disabled:opacity-50',
        className
      )}
      onClick={onClick}
    >
      <GameArt name={icon} size={size} />
      {children}
    </button>
  )
}

export function Hint({
  icon = 'cubeOpen',
  title,
  children
}: {
  icon?: GameArtName
  title: string
  children?: ReactNode
}) {
  return (
    <div className="grid justify-items-center gap-1 px-2 py-4 text-center text-sm" role="status">
      <GameArt name={icon} size={68} />
      <b>{title}</b>
      {children && <div className="text-xs leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  )
}

export function Dial({
  screen,
  open,
  counts
}: {
  screen: Screen
  open: (next: Screen) => void
  counts: Partial<Record<PhonePage, number>>
}) {
  return (
    <nav
      ref={screen.page === 'chat' ? undefined : keepPhoneNavigationClear}
      aria-label="手机分页"
      className="ga-bar grid shrink-0 grid-cols-5 gap-0.5 px-1.5 py-2 text-(--yang-parchment)"
    >
      {keys.map(([id, label, icon], i) => {
        const selected = screen.page === id || (id === 'recent' && screen.page === 'chat')
        const count = counts[id] ?? 0
        return (
          <button
            key={id}
            aria-keyshortcuts={`Alt+${i + 1}`}
            type="button"
            aria-pressed={selected}
            aria-label={label}
            title={`${label} · Alt+${i + 1}`}
            className={cn(
              'ga-press relative grid min-h-12 place-items-center gap-0.5 rounded-lg py-1 text-xs font-semibold',
              selected ? 'bg-(--yang-gold) text-(--yang-ink)' : 'hover:bg-white/15'
            )}
            onClick={() => open({ page: id })}
          >
            <GameArt name={icon} size={26} />
            <span className="yo-key-label">{label}</span>
            {count > 0 && (
              <b className="yo-number absolute -top-0.5 right-0 text-xs">
                {count > 99 ? '99+' : count}
              </b>
            )}
          </button>
        )
      })}
    </nav>
  )
}
