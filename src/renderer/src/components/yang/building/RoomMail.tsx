import { useEffect } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { GameArt } from '../illustration'
import { dismissQuestionToast, isQuestionShortcut } from '../skin/chat-notifications'
import type { Navigate } from './places'

export function RoomMail({
  questionId: id,
  go,
  suffix = '',
  children
}: {
  questionId?: string
  go: Navigate
  suffix?: string
  children: string | undefined
}) {
  const t = useTranslate()
  const label = children ?? t('yangOffice.notices.colleague', 'A colleague')
  useEffect(() => {
    // OfficeSignals may have mounted and announced the request before the room loaded.
    if (id && isQuestionShortcut(id)) {
      dismissQuestionToast(id)
    }
  }, [id])
  return (
    <button
      type="button"
      className="yo-push"
      title={label + suffix}
      data-office-question={id}
      onClick={() => go('letters')}
    >
      <GameArt name="mail" size={24} />
      <span className="flex min-w-0 items-center" aria-live={id ? 'polite' : undefined}>
        <span className="min-w-0 truncate">{label}</span>
        {suffix && <span className="shrink-0 whitespace-pre">{suffix}</span>}
      </span>
    </button>
  )
}
