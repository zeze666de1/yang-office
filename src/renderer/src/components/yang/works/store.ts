import { useCallback, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { CompanyEntry } from '../company'
import {
  feedback,
  recordOf,
  request,
  workOrder,
  type WorkFeedback,
  type WorkOrder,
  type WorkRequest
} from './model'

const changed = 'yang:engineering:change'
const keyFor = (id: string) => `yang.office.works.v1/${encodeURIComponent(id)}`
const empty: readonly WorkOrder[] = []
type Snapshot = { key: string; raw: string | null; orders: readonly WorkOrder[]; problem?: string }
let saved: Snapshot | undefined

function snapshot(profile: string): Snapshot {
  const key = keyFor(profile)
  let raw
  try {
    raw = window.localStorage.getItem(key)
  } catch {
    return { key, raw: null, orders: empty, problem: '暂时打不开工程记录，请保留你的想法。' }
  }
  if (saved?.key === key && raw === saved.raw) {
    return saved
  }
  let next: Snapshot
  try {
    const orders = raw === null ? empty : workOrder.array().parse(JSON.parse(raw))
    next = { key, raw, orders }
  } catch {
    next = { key, raw, orders: empty, problem: '工程记录读不全，已保留原件。' }
  }
  saved = next
  return next
}

function current() {
  const profile = useAppStore.getState().activeOrcaProfileId
  if (!profile) {
    throw new Error('还在确认当前公司，请稍候。')
  }
  const before = snapshot(profile)
  if (before.problem) {
    throw new Error(before.problem)
  }
  return before
}

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  window.addEventListener(changed, listener)
  return () => {
    window.removeEventListener(changed, listener)
    window.removeEventListener('storage', listener)
  }
}

export function useWorkOrders() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const read = useCallback(() => (profile ? snapshot(profile).orders : empty), [profile])
  return useSyncExternalStore(subscribe, read, () => empty)
}

export function getWorksProgress(id: string) {
  return current().orders.find((order) => order.id === id)
}

export function worksForCompany(companyId: string) {
  const snapshot = current()
  if (snapshot.key !== keyFor(companyId)) {
    throw new Error('当前公司已变化，请重新查看原工位。')
  }
  return snapshot.orders
}

function persist(before: Snapshot, item: WorkOrder) {
  const order = workOrder.parse(item)
  const rows = [order, ...before.orders.filter((o) => o.id !== order.id)]
  const raw = JSON.stringify(rows)
  if (before !== current()) {
    throw new Error('施工单刚更新过，请看最新进度。')
  }
  try {
    window.localStorage.setItem(before.key, raw)
  } catch {
    throw new Error('本机没有存下这次改动，先保留内容再试。')
  }
  const after = current()
  if (after.raw !== raw) {
    throw new Error('未能确认这次改动，请查看原单。')
  }
  window.dispatchEvent(new Event(changed))
  return after.orders[0]
}

export function submitWorksRequest(input: WorkRequest) {
  const data = request.safeParse(input)
  if (!data.success) {
    throw new Error('先选一件想改的东西，再写下你的想法。')
  }
  const before = current()
  const { target, description, source, scope, attachments, intent } = data.data
  if (data.data.seatReuse && (target.kind !== 'seat' || intent !== 'expand' || source)) {
    throw new Error('借用摆法需要另存一张目标工位单。')
  }
  const previous =
    source &&
    before.orders.find(
      (order) =>
        order.source?.operationId === source.operationId &&
        order.source.botId === source.botId &&
        order.target.kind === target.kind &&
        order.target.id === target.id &&
        order.target.instanceId === target.instanceId &&
        order.target.part === target.part &&
        order.target.botId === target.botId &&
        order.target.roomId === target.roomId &&
        order.target.sessionId === target.sessionId &&
        order.target.projectId === target.projectId &&
        order.source?.groupId === source.groupId &&
        order.source?.threadId === source.threadId
    )
  if (previous) {
    return previous
  }
  const now = Date.now()
  return persist(before, {
    id: createNonSecureContextUuid(),
    createdAt: now,
    updatedAt: now,
    status: 'draft',
    revision: 1,
    target,
    source,
    seatReuse: data.data.seatReuse,
    reportedBuild: data.data.reportedBuild,
    reportedScreen: data.data.reportedScreen,
    intent:
      intent ??
      (target.kind === 'software'
        ? 'repair'
        : target.kind === 'seat' && !target.instanceId
          ? 'expand'
          : 'make'),
    scope: scope ?? 'part',
    description,
    attachments: attachments ?? [],
    receipts: [],
    history: []
  })
}

export function reviseWork(order: WorkOrder, changes: Partial<WorkOrder>) {
  const before = current()
  const latest = before.orders.find((o) => o.id === order.id)
  if (!latest || latest.updatedAt !== order.updatedAt || latest.revision !== order.revision) {
    throw new Error('这张单刚有了新进展，请看一眼再操作。')
  }
  return persist(before, {
    ...latest,
    ...changes,
    updatedAt: Math.max(Date.now(), latest.updatedAt + 1)
  })
}

// A later suggestion has its own approval. It does not move the installed item to that revision.
export function installationAt(order: WorkOrder, revision: number) {
  const current =
    revision === order.revision ? order : order.history.find((r) => r.revision === revision)
  if (
    !current ||
    current.status === 'restored' ||
    current.installation?.revision !== revision ||
    [order, ...order.history].some(
      (r) => r.revision > revision && r.installation && r.status !== 'restored'
    )
  ) {
    return undefined
  }
  return current.installation
}

export function recordWithdrawal(order: WorkOrder, revision: number) {
  if (!installationAt(order, revision)) {
    throw new Error('这版的安装记录已变化，请核对原物。')
  }
  if (revision === order.revision) {
    return reviseWork(order, { status: 'restored' })
  }
  return reviseWork(order, {
    history: order.history.map((old) =>
      old.revision === revision ? { ...old, status: 'restored', updatedAt: Date.now() } : old
    )
  })
}

export const seatDraftReasons = ['原桌位置或摆法已变', '原件已撤回或停止共用', '需求变更，另选工位']

export function canWithdrawSeatDraft(order: WorkOrder) {
  return (
    !!order.seatReuse &&
    !order.source &&
    order.intent === 'expand' &&
    order.target.kind === 'seat' &&
    order.history.length === order.revision - 1 &&
    [order, ...order.history].every(
      (r) =>
        r.status === 'draft' &&
        !r.posted &&
        !r.sending &&
        !r.receipts.length &&
        !r.installation &&
        !r.checked &&
        !r.owner &&
        !r.ownerDecisionId
    )
  )
}

export function withdrawnSeatDraft(order: WorkOrder) {
  return !!order.seatReuse && order.status === 'restored' && !order.installation && !order.posted
}

export function withdrawSeatDraft(order: WorkOrder, reason: string) {
  const latest = getWorksProgress(order.id)
  if (!latest || !canWithdrawSeatDraft(latest) || !seatDraftReasons.includes(reason)) {
    throw new Error('请核对撤下原因。只能撤下你尚未交办的借样草稿。')
  }
  return reviseWork(order, { status: 'restored', problem: reason })
}

export function appendWorksFeedback(id: string, input: WorkFeedback) {
  const order = getWorksProgress(id)
  if (!order) {
    throw new Error('没找到原单，未改动其他物件。')
  }
  if (withdrawnSeatDraft(order)) {
    throw new Error('这张草稿已撤下，请回到原桌按当前摆法另提。')
  }
  const next = feedback.safeParse(input)
  if (!next.success) {
    throw new Error('再说说想改哪里。')
  }
  return reviseWork(order, {
    description: next.data.description,
    scope: next.data.scope ?? order.scope,
    attachments: next.data.attachments ?? order.attachments,
    history: [...order.history, recordOf(order)],
    revision: order.revision + 1,
    status: 'draft',
    posted: undefined,
    continuation: undefined,
    sending: undefined,
    owner: undefined,
    ownerDecisionId: undefined,
    installation: undefined,
    checked: undefined,
    problem: undefined,
    reportedBuild: order.target.kind === 'software' ? order.reportedBuild : undefined,
    repairEvidence: undefined,
    repairHistory: undefined,
    repairObservations: undefined,
    repairTests: undefined,
    receipts: []
  })
}

export function worksEntry(id: string): CompanyEntry & { workOrderId: string } {
  const order = getWorksProgress(id)
  return {
    tab: 'maintenance',
    workOrderId: id,
    personId: order?.target.botId,
    groupId:
      order?.posted?.threadId ??
      order?.posted?.groupId ??
      order?.target.threadId ??
      order?.target.groupId,
    subject: order?.target.label
  }
}
