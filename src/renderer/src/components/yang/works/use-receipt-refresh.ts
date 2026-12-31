import { useEffect, useEffectEvent, useMemo, useRef } from 'react'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { botGroupRoomConcerned } from '../../../../../shared/bots/bot-change-scope'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { WorkAssignment } from './model'

// The room can finish a turn before the cabinet finishes saving its attachments.
export function useReceiptRefresh(
  posted: WorkAssignment | undefined,
  deliveries: readonly Delivery[],
  busy: boolean,
  refresh: () => void
) {
  const groupId = posted?.groupId
  const postId = posted?.postId
  const room = posted?.threadId ?? groupId
  const editions = useMemo(
    () =>
      room &&
      JSON.stringify(deliveries.filter((f) => f.room === room).map((f) => [f.id, f.relays])),
    [deliveries, room]
  )
  const pending = useRef(false)
  const read = useEffectEvent(() => {
    pending.current = busy
    if (!busy) {
      refresh()
    }
  })
  useEffect(() => {
    if (!groupId || !postId) {
      return
    }
    let timer: number | undefined
    function schedule() {
      if (timer !== undefined) {
        return
      }
      timer = window.setTimeout(() => {
        timer = undefined
        read()
      }, 150)
    }
    const off = onBotsChanged(
      (_, scope) => {
        if (botGroupRoomConcerned(scope, groupId)) {
          schedule()
        }
      },
      'local',
      { kinds: ['groups'] }
    )
    schedule()
    return () => {
      off()
      window.clearTimeout(timer)
      pending.current = false
    }
  }, [groupId, postId, editions])
  // A notification received during manual work must not be discarded by runWork's lock.
  useEffect(() => {
    if (!busy && pending.current) {
      read()
    }
  }, [busy])
}
