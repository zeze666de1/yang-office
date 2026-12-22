import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useRoomQuestions } from '../cube/use-room-questions'
import { useRoomSignals } from '../chat/room-signals'
import { OfficeInboxBridge, useOfficeInbox } from '../chat/inbox'
import { reportIssue } from '../chat/inbox-store'
import { restoreDirectory } from '../company/directory-store'
import { openInOffice } from './route'
import { usePaperIndicator, usePaperMonitor } from '../workshop/paper-alert'

function PaperMonitor() {
  usePaperMonitor(useRoomSignals())
  return null
}

function Notices() {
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
      toast(label, {
        id: `yang:${id}`,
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
    for (const item of requests) {
      const key = `q/${item.id}`
      now.set(key, 1)
      if (!previous.current.has(key)) {
        show(
          item.name + (item.kind === 'approval' ? ' 想请你确认一件事' : ' 有个问题等你回'),
          '现在答',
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
          `${newest.author || '同事'} 交了「${newest.filename}」`,
          '取件',
          () => openInOffice({ desk: 'gallery', itemId: newest.id, projectId: newest.room }),
          key
        )
      }
    }
    const front = document.querySelector('[data-office-chat]')?.getAttribute('data-office-chat')
    for (const item of questions) {
      const key = `ask/${item.id}`
      now.set(key, item.at)
      if (!previous.current.has(key) && (active !== 'office' || front !== `room:${item.room}`)) {
        show(`${item.name} 在群里等你回话`, '看原话', () => openInOffice({ answer: item.id }), key)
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
          '回群',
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
        if (
          !requests.length &&
          !questions.length &&
          !document.querySelector('[data-testid="yang-paper-notice"],[aria-label="本机日报"]')
        ) {
          show(
            '今日发现到了 · 本机原稿',
            paper.room ? '回总办群' : '去捡宝台',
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
  }, [active, groups, requests, questions, newest, paper])
  return null
}

export default function OfficeSignals() {
  const ready = useAppStoreKey('workspaceSessionReady')
  useEffect(() => {
    if (ready) {
      void restoreDirectory().then(
        () => reportIssue('import', null),
        () => reportIssue('import', '未能接回部门名册，仍可查看原生员工。')
      )
    }
  }, [ready])
  return (
    <>
      <OfficeInboxBridge />
      {ready && <PaperMonitor />}
      <Notices />
    </>
  )
}
