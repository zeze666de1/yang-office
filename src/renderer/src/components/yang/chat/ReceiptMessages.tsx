import { useEffect, useState, type ComponentProps } from 'react'
import { BotGroupMessageList } from '@/components/bots/BotGroupMessageList'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { botGroupTurnReplyText, type BotGroup } from '../../../../../shared/bots/bot-group'
import { useDirectory } from '../company/directory-store'
import { canReadReceipt, earlierReceipt, receiptIndex } from '../works/receipt-origin'
import { useReceiptVisit, type ReceiptCopy } from '../works/receipt-visit'
import { ReceiptOriginal } from '../works/ReceiptText'
import { watchReceiptTurn } from './receipt-landing'

type Props = ComponentProps<typeof BotGroupMessageList> & { roster: BotGroup; roomId: string }

export function ReceiptMessages({ roster, roomId, ...props }: Props) {
  const visit = useReceiptVisit()
  const [copy, setCopy] = useState<ReceiptCopy>()
  const profile = useAppStoreKey('activeOrcaProfileId')
  const { directory, problem } = useDirectory()
  const { scrollRef, scrollMessageToTop, messages, roomRows } = props
  const current = visit ?? copy
  const key = current?.key
  const here =
    key &&
    current?.companyId === profile &&
    props.isVisible &&
    !problem &&
    props.hostId === 'local' &&
    props.groupId === key.groupId &&
    props.threadId === key.threadId &&
    roomId === (key.threadId ?? key.groupId) &&
    canReadReceipt(roster, directory, key)
  const index = here && visit ? receiptIndex(messages, visit.key) : -1

  useEffect(() => {
    const pane = scrollRef.current
    if (!pane || !visit || !here) {
      return undefined
    }
    if (index < 0) {
      if (visit.text && earlierReceipt(messages, visit.key) && visit.valid()) {
        const { companyId, key, title, text } = visit
        setCopy({ companyId, key, title, text })
        visit.cancel()
      }
      return undefined
    }
    // Room history combines reply and answer, but the transcript draws them separately.
    const turn = messages[index].turns.find((t) => t.operationId === visit.key.operationId)
    const text = botGroupTurnReplyText(turn?.reply, undefined) || visit.text
    return watchReceiptTurn(
      pane,
      index,
      { ...visit, text },
      scrollMessageToTop,
      roomRows.messageCopyText
    )
  }, [visit, here, index, messages, scrollRef, scrollMessageToTop, roomRows])

  return (
    <>
      <BotGroupMessageList {...props} revealIndex={index} />
      {here && !visit && copy?.text && (
        <ReceiptOriginal text={copy.text} title={copy.title} close={() => setCopy(undefined)} />
      )}
    </>
  )
}
