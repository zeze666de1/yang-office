import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { useAppStore } from '@/store'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { verifiedDirectory } from '../company/directory-store'
import type { WorkOrder } from './model'
import { canReadReceipt, type ReceiptTarget } from './receipt-origin'
import { requireCurrent } from './orders'

export type ReceiptCopy = {
  companyId: string
  key: ReceiptTarget
  title: string
  text: string | null
}

type Visit = ReceiptCopy & {
  valid: () => boolean
  cancel: () => void
  preview: (messageId: string) => boolean
}

let pending: Visit | undefined
const changed = 'yang:works:receipt-origin'
function subscribe(notify: () => void) {
  window.addEventListener(changed, notify)
  return () => window.removeEventListener(changed, notify)
}

export function useReceiptVisit() {
  return useSyncExternalStore(
    subscribe,
    () => pending,
    () => undefined
  )
}

export function visitReceipt(
  order: WorkOrder,
  copy: ReceiptCopy,
  openRoom: (room: string) => void
) {
  pending?.cancel()
  const { key, companyId } = copy
  const room = key.threadId ?? key.groupId
  const valid = () => {
    try {
      if (useAppStore.getState().activeOrcaProfileId !== companyId) {
        return false
      }
      requireCurrent(order)
      const directory = verifiedDirectory()
      const place = findBotGroupRoom(readBotGroupsOnHost('local') ?? [], room)
      return Boolean(
        directory &&
        place &&
        place.threadId === key.threadId &&
        canReadReceipt(place.group, directory, key)
      )
    } catch {
      return false
    }
  }
  if (!valid()) {
    toast.info('公司、成员或原单已变化，请重新核对回执。')
    return
  }
  const controller = new AbortController()
  const cancel = () => {
    if (pending?.cancel !== cancel) {
      return
    }
    pending = undefined
    window.clearTimeout(timer)
    controller.abort()
    window.dispatchEvent(new Event(changed))
  }
  // Reveal the saved answer and its replacement once each, even across list refreshes.
  const shown = new Set<string>()
  const preview = (messageId: string) => {
    const count = shown.size
    shown.add(messageId)
    return shown.size !== count
  }
  const timer = window.setTimeout(() => {
    cancel()
    if (shown.size === 0 && valid()) {
      toast.info(`当前未定位到原群第 ${key.sequence} 帖，请回工务看完整原文。`)
    }
  }, 6000)
  for (const event of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(event, cancel, { capture: true, signal: controller.signal })
  }
  pending = { ...copy, valid: () => pending?.cancel === cancel && valid(), cancel, preview }
  openRoom(room)
  window.dispatchEvent(new Event(changed))
}
