import { useEffect } from 'react'
import type { OfficeRequest } from '../chat/inbox-store'
import { GameArt } from '../illustration'
import { dismissQuestionToast, isQuestionShortcut } from '../skin/chat-notifications'
import type { Navigate } from './places'

export function RoomMail({
  request,
  go,
  children
}: {
  request?: OfficeRequest
  go: Navigate
  children: string
}) {
  // Mailbox already expands a sole request. Keep approvals and multi-item lists on their own routes.
  const id = request?.kind === 'question' ? request.id : undefined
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
