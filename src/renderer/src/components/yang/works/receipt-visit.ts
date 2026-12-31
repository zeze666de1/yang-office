import { useMemo, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { BotGroupOwnerRow } from '@/components/bots/BotGroupMessageList'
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

type Owners = ReadonlyMap<string, Pick<BotGroupOwnerRow, 'post'>>
type Origin = {
  person: string
  operation: string
  post?: Pick<ReceiptTarget, 'id' | 'sequence' | 'sessionId'>
}
type Request = (ReceiptCopy & { order: WorkOrder }) | (Origin & { companyId: string; room: string })
type Open = (room: string) => void
let pending: { cancel: () => void; resolve: (owners?: Owners) => Visit | undefined } | undefined
const changed = 'yang:works:receipt-origin'
function subscribe(notify: () => void) {
  window.addEventListener(changed, notify)
  return () => window.removeEventListener(changed, notify)
}

export function useReceiptVisit(owners?: Owners) {
  const visit = useSyncExternalStore(
    subscribe,
    () => pending,
    () => undefined
  )
  return useMemo(() => visit?.resolve(owners), [visit, owners])
}

// The room keeps the original owner post even when the answer is on a later row.
function findOrigin(owners: Owners, origin: Origin, room: string) {
  let key: ReceiptTarget | undefined
  const expected = origin.post
  for (const { post } of owners.values()) {
    for (const turn of post.turns) {
      if (turn.operationId !== origin.operation) {
        continue
      }
      const { id, sequence, groupId, threadId } = post
      const { botId, sessionId, operationId } = turn
      if (
        key ||
        turn.revoked ||
        botId !== origin.person ||
        (threadId ?? groupId) !== room ||
        (expected &&
          (id !== expected.id ||
            sequence !== expected.sequence ||
            sessionId !== expected.sessionId))
      ) {
        return
      }
      key = { id, sequence, groupId, threadId, botId, sessionId, operationId }
    }
  }
  return key
}

const missing = '当前未定位到原帖，请在原群查看历史消息。'
export function openReceiptRoom(
  companyId: string | null | undefined,
  room: string,
  openRoom: Open,
  origin?: Origin
) {
  if (!companyId || companyId !== useAppStore.getState().activeOrcaProfileId) {
    pending?.cancel()
    toast.info('当前公司已变化，请重新核对回执。')
    return
  }
  if (!origin?.operation || !origin.person) {
    pending?.cancel()
    openRoom(room)
    toast.info(missing)
    return
  }
  startVisit(
    { companyId, room, person: origin.person, operation: origin.operation, post: origin.post },
    openRoom
  )
}

export function visitReceipt(order: WorkOrder, copy: ReceiptCopy, openRoom: Open) {
  startVisit({ ...copy, order }, openRoom)
}

function startVisit(source: Request, openRoom: Open) {
  pending?.cancel()
  const { companyId } = source
  const room = 'order' in source ? (source.key.threadId ?? source.key.groupId) : source.room
  const valid = (key: ReceiptTarget) => {
    try {
      if (useAppStore.getState().activeOrcaProfileId !== companyId) {
        return false
      }
      if ('order' in source) {
        requireCurrent(source.order)
      }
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
  if ('order' in source && !valid(source.key)) {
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
    if (pending?.cancel !== cancel) {
      return
    }
    cancel()
    if (shown.size || useAppStore.getState().activeOrcaProfileId !== companyId) {
      return
    }
    if (!('order' in source)) {
      toast.info(missing)
    } else if (valid(source.key)) {
      const hint = source.text ? '请回工务看完整原文' : '请在原群查看历史消息'
      toast.info(`当前未定位到原群第 ${source.key.sequence} 帖，${hint}。`)
    }
  }, 6000)
  for (const event of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(event, cancel, { capture: true, signal: controller.signal })
  }
  pending = {
    cancel,
    resolve(owners) {
      const key = 'order' in source ? source.key : owners && findOrigin(owners, source, room)
      if (!key) {
        return
      }
      return {
        companyId,
        key,
        title: 'order' in source ? source.title : '',
        text: 'order' in source ? source.text : null,
        valid: () => pending?.cancel === cancel && valid(key),
        cancel,
        preview
      }
    }
  }
  openRoom(room)
  window.dispatchEvent(new Event(changed))
}
