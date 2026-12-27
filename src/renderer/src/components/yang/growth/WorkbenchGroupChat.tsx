import { useMemo, type ComponentProps } from 'react'
import { BotGroupChat } from '@/components/bots/BotGroupChat'
import { BotGroupMessageList } from '@/components/bots/BotGroupMessageList'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { useWorkPostAction } from '../chat/use-work-post-action'
import { RoomAsyncQuestion } from '../chat/RoomAsyncQuestion'
import { lessonRouting } from './lesson-routing'

// Bind the action once to the loaded transcript. A delayed roster must not remount the composer.
function WorkbenchMessages({
  roster,
  roomId,
  ...props
}: ComponentProps<typeof BotGroupMessageList> & { roster: BotGroup; roomId: string }) {
  const renderOwnerAction = useWorkPostAction(roster, roomId)
  return <BotGroupMessageList {...props} renderOwnerAction={renderOwnerAction} />
}

export default function WorkbenchGroupChat(props: ComponentProps<typeof BotGroupChat>) {
  const routing = useMemo(() => lessonRouting(props.roomId), [props.roomId])
  return (
    <BotGroupChat
      {...props}
      routing={routing}
      MessageList={WorkbenchMessages}
      AsyncQuestion={RoomAsyncQuestion}
    />
  )
}
