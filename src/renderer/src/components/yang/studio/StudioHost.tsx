import { Suspense, useEffect, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Navigate, Place } from '../building/places'
import type { OfficePerson } from '../company/roster'
import { GameArt } from '../illustration'
import { openLayout, studioEvent, type ChangeDraft } from './index'
import { useChangeNotes } from './change-notes'
import './studio.css'

const ChangeStudio = lazy(() => import('./ChangeStudio'))
const LayoutStudio = lazy(() => import('./LayoutStudio'))

export type StudioProps = {
  place: Place
  places: readonly Place[]
  people: readonly OfficePerson[]
  go: Navigate
  onBusy?: (value: boolean) => void
}

export function LayoutButton() {
  return (
    <button type="button" onClick={() => openLayout()} aria-label="布置当前房间">
      <GameArt name="build" size={24} />
      布置
    </button>
  )
}

export function StudioHost(props: StudioProps) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  return <CurrentStudio key={profile ?? ''} {...props} />
}

function CurrentStudio({ onBusy, ...props }: StudioProps) {
  const [draft, change] = useState<ChangeDraft>()
  const [layout, arrange] = useState<{ instanceId?: string }>()
  const notes = useChangeNotes()
  const busy = !!draft || !!layout
  useEffect(() => {
    const show = (e: Event) => {
      if (!(e instanceof CustomEvent)) {
        return
      }
      const next: ChangeDraft = e.detail
      if (!next?.target) {
        return
      }
      // A second shortcut must not rebind an open draft or its preview to another item.
      change((current) => current ?? next)
    }
    const plan = (e: Event) => {
      if (!(e instanceof CustomEvent)) {
        return
      }
      const instanceId: unknown = e.detail
      if (instanceId == null || typeof instanceId === 'string') {
        arrange({ instanceId: instanceId ?? undefined })
      }
    }
    window.addEventListener(studioEvent, show)
    window.addEventListener('yang:studio:layout', plan)
    return () => {
      window.removeEventListener(studioEvent, show)
      window.removeEventListener('yang:studio:layout', plan)
    }
  }, [])
  useEffect(() => {
    if (busy && onBusy) {
      onBusy(true)
      return () => onBusy(false)
    }
    return undefined
  }, [busy, onBusy])
  return (
    <>
      {layout && (
        <Suspense fallback={<p role="status">展开房间图…</p>}>
          <LayoutStudio {...props} {...layout} close={() => arrange(undefined)} />
        </Suspense>
      )}
      {draft && (
        <Suspense fallback={<p role="status">打开设计台…</p>}>
          <ChangeStudio
            {...props}
            draft={draft}
            notes={notes}
            close={() => change(undefined)}
            leave={() => {
              change(undefined)
              arrange(undefined)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
