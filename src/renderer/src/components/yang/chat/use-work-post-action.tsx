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
  return (post: BotGroupMessage) => {
    const link = linkFor(post)
    if (!link) {
      if (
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
    const title = t(
      'yangOffice.work.itemTitle',
      'Back to item · {{label}} · Version {{revision}}',
      {
        label: link.label,
        revision: link.revision
      }
    )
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
          {t('yangOffice.work.backToItem', 'Back to item')}
        </Button>
      </div>
    )
  }
}
