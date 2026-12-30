import { useEffect } from 'react'
import { GameArt } from '../illustration'
import { dismissQuestionToast, isQuestionShortcut } from '../skin/chat-notifications'
import type { Navigate } from './places'

export function RoomMail({
  questionId: id,
  go,
  children
}: {
  questionId?: string
  go: Navigate
  children: string
}) {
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
      data-office-question={id}
      onClick={() => go('letters')}
    >
      <GameArt name="mail" size={24} />
      <span className="min-w-0 truncate" aria-live={id ? 'polite' : undefined}>
        {children}
      </span>
    </button>
  )
}
