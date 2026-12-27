import { useIntlLocale } from '@/i18n/use-translate'
import { badgeName } from '../company/badges'
import { Button } from '@/components/ui/button'
import { GameArt } from '../illustration'
import { scenes } from '../scene/art'
import { themeFor } from '../scene/layout'
import { statusNames } from '../scene/floor'
import { useWorkshopPins } from '../workshop/preferences'
import GrowthPortrait, { growthPortraitArt } from './Portrait'
import type { Growth } from './profile'

export function statusLine(card: Growth): string {
  if (card.bubble) {
    return card.bubble
  }
  // A Home alert can fail even after the originating group has recovered.
  // This roll-up describes sessions, not the outcome of the displayed work.
  if (card.status === 'failed') {
    return card.adopted.length ? '另有会话失败' : '有会话失败'
  }
  if (card.status) {
    return statusNames[card.status] ?? '状态待核'
  }
  return card.seated ? '暂无活动' : '暂无工位'
}

export function Badge({
  card,
  specialty,
  onPerson,
  onCompany,
  onTools,
  onProject,
  onDelivery,
  compact = false
}: {
  card: Growth
  specialty?: string
  onPerson: (id: string) => void
  onCompany: (id: string) => void
  onTools?: (id: string) => void
  onProject?: (id: string) => void
  onDelivery?: (projectId: string, itemId: string) => void
  compact?: boolean
}) {
  const locale = useIntlLocale()
  const shortcuts = useWorkshopPins(card.id)
  const { decoration, mood } = growthPortraitArt({ person: card, growth: card })
  const backdrop = scenes[themeFor(card.department)]
  const { keepsake } = card
  const checkSession = card.status === 'failed' && !card.bubble
  const accepted = checkSession && !compact ? card.adopted[0] : undefined
  const pin =
    keepsake && onDelivery
      ? {
          label: `胸针 · ${keepsake.id.slice(0, 8)} · ${keepsake.filename}`,
          open: () => onDelivery(keepsake.room, keepsake.id)
        }
      : undefined
  return (
    <article
      className="yang-badge min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs"
      data-temporary={card.temporary}
    >
      <header className="yang-badge-sky yang-badge-view relative flex items-end justify-center overflow-hidden">
        <div
          aria-hidden
          className="yang-badge-room absolute inset-0"
          style={{ backgroundImage: `url("${backdrop}")` }}
        />
        <span className="ga-bar yang-badge-rank absolute flex items-center gap-1 text-xs font-semibold">
          <GameArt name={card.temporary ? 'fairy' : 'star'} size={18} />
          {card.role}
        </span>
        <GrowthPortrait
          key={card.temporary ? 'sprite' : 'staff'}
          growth={card}
          person={card}
          mood={mood}
          pin={pin}
          large
          className={compact ? 'yang-badge-head size-28' : 'yang-badge-head size-40'}
        />
        <span className="ga-scroll yang-badge-feeling absolute flex items-center gap-1 text-xs font-semibold">
          <GameArt name={decoration} size={20} />
          {card.mood}
        </span>
      </header>
      <div className="space-y-2 p-3">
        <h3 className="break-all text-lg leading-tight font-semibold">{badgeName(card)}</h3>
        {pin && (
          <Button
            size="inlineText"
            variant="link"
            className="max-w-full"
            title={pin.label}
            onClick={pin.open}
          >
            <span className="truncate">{pin.label}</span>
          </Button>
        )}
        {accepted && onDelivery && (
          <Button
            size="inlineText"
            variant="link"
            className="max-w-full"
            title={accepted.filename}
            onClick={() => onDelivery(accepted.room, accepted.id)}
          >
            <span className="truncate">最近采用 · {accepted.filename}</span>
          </Button>
        )}
        <p className="break-words text-xs text-muted-foreground">
          {card.department} · {statusLine(card)}
        </p>
        {!compact && card.aside && (
          <div className="yang-badge-bubble ga-scroll px-4 py-3 text-(--yang-ink)">
            <span className="block text-2xs font-semibold text-(--yo-oak)">小剧场</span>
            {card.aside}
          </div>
        )}
        <div className="space-y-1 border-t pt-2 text-xs">
          <p className="break-all">
            性格印象 · <b>{card.trait}</b>
          </p>
          <p className="break-all text-muted-foreground">{card.reason}</p>
          {card.evidence?.length && onProject ? (
            <div className="space-y-0.5" aria-label="性格印象的来历">
              {card.evidence.map(({ room, file, label }) => (
                <Button
                  key={file ?? room}
                  className="flex min-h-6 max-w-full justify-start"
                  size="inlineText"
                  variant="link"
                  title={label}
                  onClick={() => (file && onDelivery ? onDelivery(room, file) : onProject(room))}
                >
                  <GameArt name={file ? 'file' : 'chat'} size={16} />
                  <span className="truncate">{label}</span>
                </Button>
              ))}
            </div>
          ) : null}
          <p className="break-all">
            {specialty ? <span className="mb-1 block">拿手活 · {specialty}</span> : null}
            作品 ·{' '}
            {card.interests.length
              ? card.interests.join('、')
              : card.deliveriesKnown
                ? '还没有采用记录'
                : '待核对'}
          </p>
          {onDelivery && card.adopted.length > 0 && (
            <details key={card.id}>
              <summary className="cursor-pointer">核对采用版 · {card.adopted.length}</summary>
              <div className="scrollbar-sleek max-h-40 space-y-1 overflow-y-auto">
                {card.adopted.map((edition) => (
                  <Button
                    key={edition.id}
                    variant="link"
                    size="inlineText"
                    className="flex min-h-6 max-w-full justify-start"
                    title={edition.filename}
                    onClick={() => onDelivery(edition.room, edition.id)}
                  >
                    <span className="truncate">
                      {edition.craft} · {edition.id.slice(0, 8)} · {edition.filename}
                    </span>
                  </Button>
                ))}
              </div>
            </details>
          )}
          {card.partners[0] && (
            <p className="break-all">
              搭档 · {card.partners[0].name}（{card.partners[0].department}）
            </p>
          )}
          {shortcuts.length > 0 && (
            <p className="break-all">
              常用快捷项 ·{' '}
              {shortcuts
                .slice(0, 3)
                .map((item) => item.title)
                .join('、')}
            </p>
          )}
          {card.createdAt != null && (
            <p className="text-muted-foreground">
              {new Date(card.createdAt).toLocaleDateString(locale)} 建档
            </p>
          )}
        </div>
        <div className="yang-badge-actions flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            surface="office"
            className="flex-1"
            variant="ghost"
            onClick={() => onPerson(card.id)}
          >
            <GameArt name="chat" size={18} />
            {checkSession ? '单聊核对' : '单聊'}
          </Button>
          <Button
            size="sm"
            surface="office-slot"
            className="flex-1"
            variant="ghost"
            onClick={() => onCompany(card.id)}
          >
            <GameArt name="people" size={18} />
            {card.temporary ? '转正或调岗' : '改工牌'}
          </Button>
          {compact && onTools && (
            <Button
              size="sm"
              variant="ghost"
              surface="office-slot"
              onClick={() => onTools(card.id)}
            >
              <GameArt name="bag" size={18} />
              装备
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}
