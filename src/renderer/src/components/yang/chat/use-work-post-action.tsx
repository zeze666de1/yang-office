import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { useWorkPostLinks } from '../works/post-return'
import { NewTopic } from './ProjectContext'
import { unstartedRecipient } from './room-post'

export function useWorkPostAction(
  roster: BotGroup,
  roomId: string,
  select?: (route: `room:${string}`) => void
) {
  const t = useTranslate()
  const linkFor = useWorkPostLinks(roster, roomId)
  return (post: BotGroupMessage, handoff?: BotGroupMessage) => {
    const link = linkFor(post, handoff)
    if (!link) {
      if (
        handoff ||
        roster.hostId !== 'local' ||
        (post.threadId ?? post.groupId) !== roomId ||
        !unstartedRecipient(post)
      ) {
        return null
      }
      return (
        <div className="flex justify-end">
          <NewTopic room={roster} from={post} onOpen={select && ((id) => select(`room:${id}`))} />
        </div>
      )
    }
    const orderLabel = link.seat
      ? t('yangOffice.work.openOrder', 'View work order · Version {{revision}}', {
          revision: link.revision
        })
      : undefined
    const title = orderLabel
      ? [orderLabel, link.label].join(' · ')
      : t('yangOffice.work.itemTitle', 'Back to item · {{label}} · Version {{revision}}', {
          label: link.label,
          revision: link.revision
        })
    return (
      <div className="flex justify-end">
        <Button
          type="button"
          size="xs"
          variant="outline"
          title={title}
          aria-label={title}
          onClick={() => {
            const notice = link.open()
            if (notice) {
              toast.info(notice)
            }
          }}
        >
          {orderLabel ?? t('yangOffice.work.backToItem', 'Back to item')}
        </Button>
      </div>
    )
  }
}
