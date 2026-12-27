import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { BotGroupAsyncQuestionProps } from '@/components/bots/BotGroupApprovalDock'
import { NativeChatQuestionCard } from '@/components/native-chat/prompts/NativeChatQuestionCard'
import { useTranslate } from '@/i18n/use-translate'
import type { AskPrompt } from '../../../../../shared/native-chat/input/questions/native-chat-ask-types'
import { sendOfficeAnswer, useOfficeAsyncQuestion } from './async-prompt'
import type { OfficeRequest } from './inbox-store'

export function RoomAsyncQuestion({
  session,
  selected,
  reportWaiting,
  ...seat
}: BotGroupAsyncQuestionProps) {
  const { ask, id } = useOfficeAsyncQuestion(
    seat.sessionId,
    { items: session.liveJournalItems, submissions: session.submissions, epoch: session.epoch },
    // The submissions page belongs to the visible history window. Never mix an older
    // page's receipts with a live question.
    session.readCurrent && !session.historyWindow.shown && !session.prompts.length
  )
  const waiting = Boolean(id && ask.prompt)
  useEffect(() => {
    if (waiting) {
      reportWaiting(seat.sessionId, true)
      return () => reportWaiting(seat.sessionId, false)
    }
    return undefined
  }, [waiting, reportWaiting, seat.sessionId])
  if (!selected || !id || !ask.prompt) {
    return null
  }
  return (
    <RoomAnswer
      key={id}
      request={{ ...seat, id, kind: 'question' }}
      prompt={ask.prompt}
      answerPending={ask.answerPending}
      dismiss={ask.dismiss}
    />
  )
}

function RoomAnswer({
  request,
  prompt,
  answerPending,
  dismiss
}: {
  request: OfficeRequest
  prompt: AskPrompt
  answerPending: boolean
  dismiss: () => void
}) {
  const t = useTranslate()
  const [submitting, setSubmitting] = useState(false)
  // A roster refresh must not send after the room changed or the question was retired.
  const current = useRef(false)
  useLayoutEffect(() => {
    current.current = !answerPending
    return () => {
      current.current = false
    }
  }, [answerPending])
  return (
    <div className="flex min-h-0 shrink flex-col">
      <NativeChatQuestionCard
        memoryKey={request.id}
        prompt={prompt}
        shouldFocus={false}
        isSubmitting={submitting || answerPending}
        onCancel={dismiss}
        onAnswer={(selections) => {
          if (!current.current || submitting) {
            return
          }
          // NativeChatQuestionCard latches the click until this pending state commits.
          setSubmitting(true)
          void sendOfficeAnswer(request, prompt, selections, () => current.current)
            .catch(() => null)
            .then((receipt) => {
              if (!receipt) {
                setSubmitting(false)
                if (current.current) {
                  toast.error(
                    t(
                      'yangOffice.chat.answerUnconfirmed',
                      'Your reply is unconfirmed. Check the original question card.'
                    )
                  )
                }
              }
            })
        }}
      />
    </div>
  )
}
