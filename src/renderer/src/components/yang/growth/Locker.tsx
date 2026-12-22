import { useState } from 'react'
import { RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openBotSettings } from '@/components/bots/bot-settings-open'
import { BotSoulBody } from '@/components/settings/bots/BotSoulAndMemoryBodies'
import { useBotHome } from '@/components/settings/bots/use-bot-home-file'
import type { Bot } from '../../../../../shared/bot-types'
import { PersonalMemory } from '../knowledge/Memory'
import { changeLife, dress, useLifePreferences } from '../life/preferences'
import { voice } from '../life/stories'
import GrowthPortrait, { accessories } from './Portrait'
import type { Growth } from './profile'
import { outfitCount } from './wardrobe'

export function Locker({ card }: { card: Growth }) {
  const prefs = useLifePreferences()
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto font-semibold">
          {card.temporary ? '先选好转正的样子' : '挑个新造型'}
        </h4>
        <Button size="xs" variant="ghost" onClick={() => dress(card.id, null)}>
          <RefreshCw />
          恢复原样
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: outfitCount }, (_, i) => (
          <Button
            key={i}
            size="xs-tight"
            className="h-auto min-w-0"
            variant={!card.uniform?.maintenance && card.avatar === i ? 'secondary' : 'outline'}
            aria-label={`造型 ${i + 1}`}
            aria-pressed={!card.uniform?.maintenance && card.avatar === i}
            onClick={() => dress(card.id, { avatar: i })}
          >
            <GrowthPortrait
              person={card}
              large
              className="my-1 aspect-square w-full max-w-24"
              growth={{ ...card, temporary: false, avatar: i }}
            />
          </Button>
        ))}
      </div>
      <h4 className="font-semibold">工牌挂饰</h4>
      <div className="flex flex-wrap gap-1">
        {accessories.map(([id, name, Icon]) => (
          <Button
            key={id}
            size="sm"
            variant={card.accessory === id ? 'secondary' : 'outline'}
            aria-pressed={card.accessory === id}
            onClick={() =>
              dress(
                card.id,
                id === 'none' ? { accessory: id, keepsake: undefined } : { accessory: id }
              )
            }
          >
            {Icon && <Icon />}
            {name}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {card.keepsake
          ? '换个挂饰也能带着原作。选「不戴」会取下作品胸针。'
          : card.adopted.length > 0 && '在作品页选「别到工牌」，再点胸针就能回到原作。'}
        {prefs.temporary ? '这次装扮只在当前窗口保留。' : '装扮跟着这张工牌，保存在本机。'}
        {card.temporary ? '小精灵先戴挂饰，转正后穿上新造型。' : '原生聊天头像保持原样。'}
      </p>
    </section>
  )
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
