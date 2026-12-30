import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { INLINE_ACTION_CLASS_NAMES } from '@/components/ui/sonner'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useRoomQuestions } from '../cube/use-room-questions'
import { useRoomSignals } from '../chat/room-signals'
import { OfficeInboxBridge, useOfficeInbox } from '../chat/inbox'
import { reportIssue } from '../chat/inbox-store'
import { restoreDirectory } from '../company/directory-store'
import { hasPhoneNoticeSpace, isQuestionShortcut } from '../skin/chat-notifications'
import { openInOffice } from './route'
import { claimPaperNotice, usePaperIndicator, usePaperMonitor } from '../workshop/paper-alert'

function PaperMonitor() {
  usePaperMonitor(useRoomSignals())
  return null
}

function Notices() {
  const t = useTranslate()
  const active = useAppStoreKey('activeView')
  const groups = useRoomSignals()
  const questions = useRoomQuestions(groups)
  const { requests, deliveries } = useOfficeInbox()
  const previous = useRef(new Map<string, number>())
  const first = useRef(true)
  const newest = deliveries[0]
  const paper = usePaperIndicator()
  const announced = useRef<string | undefined>(undefined)
  useEffect(() => {
    const now = new Map<string, number>()
    const show = (label: string, action: string, run: () => void, id: string) => {
      // A narrow window has no room beside the phone. Keep questions above the answer choices.
      const compact =
        active === 'office' &&
        (id.startsWith('q/') || id.startsWith('ask/')) &&
        !hasPhoneNoticeSpace()
      toast(label, {
        id: `yang:${id}`,
        ...(compact && {
          position: 'top-left' as const,
          classNames: { ...INLINE_ACTION_CLASS_NAMES, toast: 'py-1!' }
        }),
        action: {
          label: action,
          onClick: () => {
            run()
            if (active !== 'office') {
              appStoreActions.setActiveView('office')
            }
          }
        }
      })
    }
    // A list or summary alone cannot replace a direct reply action.
    const answer = document.querySelector<HTMLElement>('[data-office-answer]')?.dataset.officeAnswer
    for (const item of requests) {
      const key = `q/${item.id}`
      now.set(key, 1)
      if (
        !previous.current.has(key) &&
        item.id !== answer &&
        !(active === 'office' && item.kind === 'question' && isQuestionShortcut(item.id))
      ) {
        show(
          item.kind === 'approval'
            ? t('yangOffice.notices.approval', '{{name}} needs your confirmation', {
                name: item.name
              })
            : t('yangOffice.notices.question', '{{name}} has a question for you', {
                name: item.name
              }),
          t('yangOffice.notices.respond', 'Respond now'),
          () => openInOffice({ answer: item.id }),
          key
        )
      }
    }
    if (newest) {
      const key = `d/${newest.id}`
      now.set(key, newest.recorded)
      if (!first.current && !previous.current.has(key) && Date.now() - newest.recorded < 60_000) {
        show(
          t('yangOffice.notices.delivery', '{{author}} submitted “{{filename}}”', {
            author: newest.author || t('yangOffice.notices.colleague', 'A colleague'),
            filename: newest.filename
          }),
          t('yangOffice.notices.viewDelivery', 'View delivery'),
          () => openInOffice({ desk: 'gallery', itemId: newest.id, projectId: newest.room }),
          key
        )
      }
    }
    const front = document.querySelector('[data-office-chat]')?.getAttribute('data-office-chat')
    for (const item of questions) {
      const key = `ask/${item.id}`
      now.set(key, item.at)
      if (
        !previous.current.has(key) &&
        (active !== 'office' || (front !== `room:${item.room}` && !isQuestionShortcut(item.id)))
      ) {
        show(
          t('yangOffice.notices.groupQuestion', '{{name}} is waiting for your reply in the group', {
            name: item.name
          }),
          t('yangOffice.notices.viewMessage', 'View message'),
          () => openInOffice({ answer: item.id }),
          key
        )
      }
    }
    for (const g of groups) {
      const key = `g/${g.room}`
      now.set(key, g.at)
      const last = previous.current.get(key)
      if (
        last !== undefined &&
        g.unread &&
        !g.latestQuestion &&
        !g.text.includes('【问你】') &&
        g.at > last &&
        (active !== 'office' || front !== `room:${g.room}`)
      ) {
        show(
          `${g.title} · ${g.by}  ${g.text.slice(0, 55)}`,
          t('yangOffice.notices.backToGroup', 'Back to group'),
          () => openInOffice({ desk: 'chat', direct: false, projectId: g.room }),
          key
        )
      }
    }
    if (paper?.unread) {
      const key = `paper/${paper.version}`
      now.set(key, 1)
      if (announced.current !== paper.version) {
        announced.current = paper.version
        const visible = document.querySelector(
          '[data-testid="yang-paper-notice"],[aria-label="本机日报"]'
        )
        if (!requests.length && !questions.length && claimPaperNotice(paper.version) && !visible) {
          show(
            t('yangOffice.notices.report', 'Today’s discovery report is ready · Local original'),
            paper.room
              ? t('yangOffice.notices.backToOfficeGroup', 'Back to HQ chat')
              : t('yangOffice.notices.discovery', 'Open discovery desk'),
            () =>
              openInOffice(
                paper.room
                  ? { desk: 'chat', direct: false, projectId: paper.room }
                  : { desk: 'discovery' }
              ),
            key
          )
        }
      }
    }
    for (const key of previous.current.keys()) {
      if (
        (key.startsWith('q/') || key.startsWith('ask/') || key.startsWith('paper/')) &&
        !now.has(key)
      ) {
        toast.dismiss(`yang:${key}`)
      }
    }
    previous.current = now
    first.current = false
  }, [active, groups, requests, questions, newest, paper, t])
  return null
}

export default function OfficeSignals() {
  const ready = useAppStoreKey('workspaceSessionReady')
  const profile = useAppStoreKey('activeOrcaProfileId')
  useEffect(() => {
    if (!ready || !profile) {
      return
    }
    // restoreDirectory checks the destination snapshot. Do not publish a stale result either.
    let live = true
    const finish = (problem: string | null) => {
      if (live) {
        reportIssue('import', problem)
      }
    }
    void restoreDirectory().then(
      () => finish(null),
      () =>
        finish(
          translate(
            'yangOffice.notices.directoryUnavailable',
            'Could not restore the department roster. You can still view employees in the workbench.'
          )
        )
    )
    return () => {
      live = false
    }
  }, [ready, profile])
  return (
    <>
      <OfficeInboxBridge />
      {ready && profile && <PaperMonitor key={profile} />}
      <Notices />
    </>
  )
}
