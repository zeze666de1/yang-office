import { useEffect } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { badgeName } from '../company/badges'
import { GameArt } from '../illustration'
import { dismissQuestionToast, isQuestionShortcut } from '../skin/chat-notifications'
import type { Navigate } from './places'

export function RoomMail({
  questionId: id,
  go,
  suffix = '',
  reply,
  children
}: {
  questionId?: string
  go: Navigate
  suffix?: string
  reply?: { count: number; by: Parameters<typeof badgeName>[0] | undefined }
  children: string | undefined
}) {
  const t = useTranslate()
  const label = children ?? t('yangOffice.notices.colleague', 'A colleague')
  const waiting = reply?.count ?? 0
  const sender = reply?.by
  const name = sender?.name ?? label
  const badge = sender ? badgeName(sender) : name
  const identity = name === label ? badge : `${badge}（${label}）`
  const detail = waiting
    ? t('yangOffice.notices.roomReply', 'Awaiting reply · {{total}}', { total: waiting })
    : ''
  const title = waiting ? `${identity} ${detail}` : label + suffix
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
      title={title}
      aria-label={waiting ? title : undefined}
      data-waiting={waiting || undefined}
      data-office-question={id}
      onClick={() => go('letters')}
    >
      <GameArt name="mail" size={24} />
      <span className="flex min-w-0 items-center" aria-live={id ? 'polite' : undefined}>
        <span className="min-w-0 truncate">{name}</span>
        {waiting > 0 && (
          <span className="shrink-0 whitespace-pre">
            {badge.slice(name.length)}
            <span data-mail-reply="full"> {detail}</span>
            <span data-mail-reply="brief">
              {' '}
              {t('yangOffice.notices.roomReplyShort', 'Req: {{total}}', { total: waiting })}
            </span>
          </span>
        )}
        {suffix && <span className="shrink-0 whitespace-pre">{suffix}</span>}
      </span>
    </button>
  )
}
