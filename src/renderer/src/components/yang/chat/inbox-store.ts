import { useSyncExternalStore } from 'react'
import type {
  Delivery,
  DeliveryRequest,
  DeliverySource
} from '../../../../../shared/yang-deliveries'

export type OfficeRequest = {
  id: string
  botId: string
  name: string
  groupId?: string
  threadId?: string
  sessionId: string
  kind: 'question' | 'approval'
}

type Inbox = {
  deskLoaded: boolean
  requests: OfficeRequest[]
  issues: string[]
  deliveries: Delivery[]
  pending: ReadonlySet<string>
}

const issues = new Map<string, string>()
const listeners = new Set<() => void>()
let state: Inbox = {
  deskLoaded: false,
  requests: [],
  issues: [],
  deliveries: [],
  pending: new Set()
}

function update(patch: Partial<Inbox>) {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

export function reportIssue(key: string, message: string | null) {
  if (message === null) {
    if (!issues.delete(key)) {
      return
    }
  } else {
    if (issues.get(key) === message) {
      return
    }
    issues.set(key, message)
  }
  update({ issues: [...issues.values()] })
}

export function reportPrompt(sessionId: string, request: OfficeRequest | null) {
  const old = state.requests.find((r) => r.sessionId === sessionId)
  if (old?.id === request?.id && old?.name === request?.name) {
    return
  }
  const requests = state.requests.filter((r) => r.sessionId !== sessionId)
  if (request) {
    requests.push(request)
  }
  const pending = new Set(state.pending)
  if (old && old.id !== request?.id) {
    pending.delete(old.id)
  }
  update({ requests, pending })
}

// An accepted answer stays locked through phone closure until its exact revision retires.
export async function answerOnce(id: string, send: () => Promise<unknown>) {
  if (state.pending.has(id) || !state.requests.some((r) => r.id === id)) {
    return
  }
  update({ pending: new Set(state.pending).add(id) })
  try {
    if ((await send()) == null) {
      throw new Error('原会话未确认答复，请核对后再试。')
    }
  } catch (error) {
    const pending = new Set(state.pending)
    pending.delete(id)
    update({ pending })
    throw error
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const read = () => state
export function useOfficeInbox() {
  return useSyncExternalStore(subscribe, read)
}

let tail = Promise.resolve()
const receipts = new Set<(source: DeliverySource) => void>()
export function onManualReceipt(listener: (source: DeliverySource) => void) {
  receipts.add(listener)
  return () => receipts.delete(listener)
}

export function updateDesk(request: DeliveryRequest) {
  const run = tail.then(async () => {
    if (!window.api.yangDeliveries) {
      throw new Error('请在桌面应用中取件。')
    }
    const deliveries = await window.api.yangDeliveries(request)
    if (request.action !== 'preview' && request.action !== 'reference') {
      update({ deliveries, deskLoaded: true })
    }
    if (request.action === 'save' && request.userSelected) {
      for (const receipt of receipts) {
        receipt(request.source)
      }
    }
    return deliveries
  })
  tail = run.then(
    () => undefined,
    () => undefined
  )
  return run
}
