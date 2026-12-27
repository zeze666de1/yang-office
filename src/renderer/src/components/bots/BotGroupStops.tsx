import { useCallback } from 'react'
import { toast } from 'sonner'
import { callBotRpc } from '@/lib/bot-hosts'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { BotGroupRoomTools, MemberStop } from './bot-group-room-tools'
import { botErrorText } from './bot-presentation'

export function useRoomStop(
  group: BotGroup | undefined,
  threadId: string | undefined,
  refresh: () => void
) {
  const stop = useCallback(
    (target?: MemberStop) => {
      if (!group) {
        return
      }
      void callBotRpc<{ results: { ok: boolean; refusal?: { message: string } }[] }>(
        group,
        'bots.groups.stop',
        { groupId: group.id, threadId, ...target }
      )
        .then(({ results }) => {
          for (const result of results) {
            if (!result.ok) {
              toast.error(
                result.refusal?.message ??
                  translate('bots.groups.stopCouldNotBeConfirmed', 'Stop could not be confirmed.')
              )
            }
          }
        })
        .catch((error: unknown) => {
          toast.error(botErrorText(error))
          refresh()
        })
    },
    [group, threadId, refresh]
  )
  const stopAll = useCallback(() => stop(), [stop])
  return { stop, stopAll }
}

// The office uses the same targets in its room menu.
export function BotGroupStops({
  stops,
  stop,
  bots
}: Pick<BotGroupRoomTools, 'stops' | 'stop'> & { bots: readonly Bot[] }) {
  const t = useTranslate()
  if (!stops.length) {
    return null
  }
  return (
    <div className="scrollbar-sleek flex max-h-24 flex-wrap gap-1 overflow-auto">
      {stops.map((target) => {
        const bot = bots.find((b) => b.id === target.botId)
        if (!bot) {
          return null
        }
        const sameName = bots.some((b) => b.id !== bot.id && b.name === bot.name)
        const name = sameName ? `${bot.name} · ${bot.id.slice(-6)}` : bot.name
        return (
          <Button
            key={target.expectedMember.sessionId}
            size="xs"
            variant="ghost"
            onClick={() => stop(target)}
          >
            {t('bots.groups.stopMemberRoom', 'Stop {{name}} in this topic, including queued work', {
              name
            })}
          </Button>
        )
      })}
    </div>
  )
}
