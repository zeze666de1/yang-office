import { useState } from 'react'
import { Sparkles, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openBotSettings } from '@/components/bots/bot-settings-open'
import { BotSoulBody } from '@/components/settings/bots/BotSoulAndMemoryBodies'
import { useBotHome } from '@/components/settings/bots/use-bot-home-file'
import type { Bot } from '../../../../../shared/bot-types'
import { PersonalMemory } from '../knowledge/Memory'
import { changeLife, useLifePreferences } from '../life/preferences'
import { voice } from '../life/stories'
import { Atelier, lookFigure, type FittingPreview } from '../expressions/Atelier'
import { accessories } from './Portrait'
import type { Growth } from './profile'

export function useFittingBadge() {
  const { scope } = useLifePreferences()
  const [preview, setPreview] = useState<FittingPreview>()
  function badgeFor(card: Growth): Growth {
    if (preview?.personId !== card.id || preview.scope !== scope) {
      return card
    }
    // Only project the outfit. The current card still owns activity, deliveries and pins.
    const figure = lookFigure(card, preview.draft)
    return {
      ...card,
      avatar: figure.avatar,
      accessory: accessories.find(([id]) => id === figure.pin)?.[0] ?? 'none',
      uniform: {
        duty: 'department',
        hue: 0,
        ...card.uniform,
        parts: figure.parts,
        maintenance: !!figure.maintenance
      }
    }
  }
  return { badgeFor, setPreview }
}

export function Locker({
  card,
  onPreview
}: {
  card: Growth
  onPreview?: (preview?: FittingPreview) => void
}) {
  const prefs = useLifePreferences()
  return <Atelier card={card} key={`${prefs.scope}/${card.id}`} onPreview={onPreview} />
}

export function Personal({
  card,
  bot,
  onDelivery,
  onKnowledge
}: {
  card: Growth
  bot?: Bot
  onDelivery?: (room: string, file: string) => void
  onKnowledge?: (id: string) => void
}) {
  const [edit, setEdit] = useState(false)
  const home = useBotHome(bot ?? null)
  const prefs = useLifePreferences()
  const muted = prefs.muted.includes(card.id)
  const [, , , , question, answer] = voice(card)
  return (
    <section className="space-y-3">
      {card.habits?.length ? (
        <div className="space-y-2">
          <h4 className="font-semibold">作品里的习惯</h4>
          {card.habits.map(({ craft, count, examples }) => (
            <div key={craft} className="flex flex-wrap items-center gap-1 text-xs">
              <b>
                {craft} · {count} 轮采用
              </b>
              {onDelivery &&
                examples.map((file) => (
                  <Button
                    key={file.id}
                    variant="outline"
                    size="xs"
                    className="max-w-full"
                    onClick={() => onDelivery(file.room, file.id)}
                  >
                    <span className="truncate">
                      {file.id.slice(0, 8)} · {file.filename}
                    </span>
                  </Button>
                ))}
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto font-semibold">茶水间采访</h4>
        <Button
          size="xs"
          variant="ghost"
          aria-pressed={muted}
          onClick={() =>
            changeLife((previous) => ({
              ...previous,
              muted: previous.muted.includes(card.id)
                ? previous.muted.filter((id) => id !== card.id)
                : [...previous.muted, card.id]
            }))
          }
        >
          {muted ? <VolumeX /> : <Volume2 />}
          {muted ? '恢复闲聊' : '让这位安静会儿'}
        </Button>
      </div>
      {prefs.quiet || muted ? (
        <p className="text-xs text-muted-foreground">闲聊已静音。工作提醒照常。</p>
      ) : (
        <div className="rounded-lg bg-muted p-3">
          <p className="text-xs text-muted-foreground">岗位小剧场 · {question}</p>
          <p className="mt-1">{answer}</p>
        </div>
      )}
      <h4 className="font-semibold">本人的性格和偏好</h4>
      <p className="text-xs text-muted-foreground">
        这里打开的是 {card.name} 的原生档案。改性格会影响以后的交流，长期偏好可以记在个人记忆里。
      </p>
      <div className="flex flex-wrap gap-2">
        {bot && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={edit}
            onClick={() => {
              if (home) {
                setEdit((v) => !v)
              } else {
                openBotSettings(bot.id, 'soul')
              }
            }}
          >
            <Sparkles />
            {edit ? '收起性格' : '查看性格设定'}
          </Button>
        )}
        {onKnowledge && (
          <Button size="sm" variant="ghost" onClick={() => onKnowledge(card.id)}>
            去档案室
          </Button>
        )}
      </div>
      {edit && home && <BotSoulBody home={home} />}
      <PersonalMemory personId={card.id} />
    </section>
  )
}
