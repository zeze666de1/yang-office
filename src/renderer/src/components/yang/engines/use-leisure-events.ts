import { useEffect, useEffectEvent, useRef } from 'react'
import type { LeisureNotice, LeisureState } from '../../../../../shared/yang-engines/leisure'
import type { Growth } from '../growth/profile'

type Waiting = {
  event: Extract<LeisureNotice, { kind: 'apply' }>
  until: number
  live: () => boolean
}

// The host has checked other sessions, but its terminal event can arrive before the
// sidebar replaces this employee's own working flag. Recheck on existing store updates.
export function useLeisureEvents(
  growth: ReadonlyMap<string, Growth>,
  state: LeisureState | undefined,
  handle: (event: LeisureNotice, live: () => boolean, stale: boolean) => Promise<void>,
  unavailable: (profile: string) => void
) {
  const waiting = useRef<Waiting | undefined>(undefined)
  const dispatch = useEffectEvent((event: LeisureNotice, live: () => boolean, until: number) => {
    if (event.kind === 'apply') {
      const person = growth.get(event.run.botId)
      if (
        person?.status === 'working' &&
        !person.bubble &&
        !person.followUpId &&
        state?.enabled &&
        state.revision === event.revision &&
        performance.now() < until
      ) {
        waiting.current = { event, live, until }
        return
      }
      waiting.current = undefined
    }
    void handle(event, live, performance.now() >= until).catch(() => {
      if (live()) {
        unavailable(event.profile)
      }
    })
  })
  useEffect(() => {
    const pending = waiting.current
    if (pending) {
      dispatch(pending.event, pending.live, pending.until)
    }
  }, [growth, state])
  useEffect(() => {
    let live = true
    const off = window.api.onYangLeisure?.((event) => {
      if (event.kind !== 'state') {
        dispatch(event, () => live, performance.now() + 3000)
      }
    })
    return () => {
      live = false
      waiting.current = undefined
      off?.()
    }
  }, [])
}
