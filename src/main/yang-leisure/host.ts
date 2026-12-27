import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { WebContents } from 'electron'
import {
  LEISURE_PREFIX,
  leisureRequest,
  type LeisureEvent,
  type LeisureRun
} from '../../shared/yang-engines/leisure'
import type { Store } from '../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { AutomationService } from '../automations/automation-service'
import { senderIs } from '../window/app-window-registry'
import { isFullTrustUIRenderer } from '../ipc/ui'
import { LeisureBook } from './book'
import { leisureTicks } from './tick'
import { chooseEmployee, eligibleForLeisure } from './decision'

type Slot = {
  root: string
  book: LeisureBook
  ui: WebContents
  busy?: boolean
  ask?: { ticket: string; at: number; runtime: OrcaRuntimeService; service: AutomationService }
}
const slots = new WeakMap<Store, Slot>()

function connected(store: Store, slot: Slot) {
  return (
    slots.get(store) === slot &&
    store.getProfileStorageDirectory() === slot.root &&
    !slot.ui.isDestroyed() &&
    senderIs(slot.ui, 'main') &&
    isFullTrustUIRenderer(slot.ui)
  )
}

function publish(store: Store, slot: Slot, notice: LeisureEvent) {
  if (connected(store, slot)) {
    slot.ui.send('yang:leisure-event', { ...notice, profile: basename(slot.root) })
  }
}

// Keep one write lane per company across A → B → A. Tickets and window ownership stay with the slot.
const books = new WeakMap<Store, Map<string, LeisureBook>>()

function bookFor(store: Store, root: string) {
  let profiles = books.get(store)
  if (!profiles) {
    profiles = new Map()
    books.set(store, profiles)
  }
  let book = profiles.get(root)
  if (!book) {
    book = new LeisureBook(root, (state) => {
      const slot = slots.get(store)
      if (slot?.root === root) {
        publish(store, slot, { kind: 'state', state })
      }
    })
    profiles.set(root, book)
  }
  return book
}

export async function tickLeisure(
  store: Store,
  runtime: OrcaRuntimeService,
  service: AutomationService
) {
  const slot = slots.get(store)
  if (!slot || !slot.book.enabled() || slot.busy || !connected(store, slot)) {
    return
  }
  const now = Date.now()
  const state = await slot.book.read()
  const last = state.runs[0]
  if (last?.status === 'pending' && now - last.at > 180_000) {
    await slot.book.revise(last.id, (run) =>
      run.status === 'pending' ? { ...run, status: 'unknown' } : undefined
    )
  }
  if (
    !connected(store, slot) ||
    slot.busy ||
    !slot.book.enabled(state.revision) ||
    !eligibleForLeisure(state.runs, now)
  ) {
    return
  }
  const ticket = randomUUID()
  slot.ask = { ticket, at: now, runtime, service }
  publish(store, slot, { kind: 'ask', ticket })
}

export async function handleLeisure(store: Store, ui: WebContents, input: unknown) {
  const request = leisureRequest.parse(input)
  const root = store.getProfileStorageDirectory()
  if (
    !input ||
    typeof input !== 'object' ||
    !('profile' in input) ||
    input.profile !== basename(root)
  ) {
    throw new Error('当前公司已切换，请重新查看娱乐设置。')
  }
  let slot = slots.get(store)
  if (!slot || slot.root !== root) {
    slot = { root, book: bookFor(store, root), ui }
    slots.set(store, slot)
  }
  const current = slot
  const book = current.book
  if (current.ui !== ui && (current.ui.isDestroyed() || !senderIs(current.ui, 'main'))) {
    current.ui = ui
    current.ask = undefined
  }
  const checkCurrent = () => {
    if (current.ui !== ui || !connected(store, current)) {
      throw new Error('请从当前办公楼查看娱乐设置')
    }
  }
  checkCurrent()
  if (!leisureTicks.has(store)) {
    leisureTicks.set(store, (runtime, service) => {
      void tickLeisure(store, runtime, service).catch((error) => {
        console.warn('[yang] leisure check unavailable', error)
      })
    })
  }
  if (request.action === 'switch') {
    current.ask = undefined
    await book.toggle(request.enabled)
  }
  if (request.action === 'ack') {
    await book.acknowledge(request.id, request.receipt)
  }
  const state = await book.read()
  checkCurrent()
  const ask = current.ask
  if (
    request.action === 'offer' &&
    ask &&
    ask.ticket === request.ticket &&
    !current.busy &&
    book.enabled(state.revision) &&
    Date.now() - ask.at < 30_000
  ) {
    current.ask = undefined
    current.busy = true
    const revision = state.revision
    const active = () => connected(store, current) && current.ui === ui && book.enabled(revision)
    try {
      const { idleEmployee, takeLeisureTurn, meterLeisure } = await import('./turn')
      if (active()) {
        const offer = chooseEmployee(
          request.offers.filter((candidate) => idleEmployee(ask.runtime, candidate)),
          state.runs,
          Date.now()
        )
        const bot = offer && idleEmployee(ask.runtime, offer)
        if (bot && offer) {
          const id = LEISURE_PREFIX + randomUUID().slice(LEISURE_PREFIX.length)
          const run: LeisureRun = {
            id,
            botId: bot.id,
            agent: bot.agent,
            at: Date.now(),
            status: 'preparing'
          }
          await book.record(run)
          const result: LeisureRun = active()
            ? await takeLeisureTurn(ask.runtime, bot, offer, run, active, async (running) => {
                const saved = await book.revise(id, (previous) =>
                  active() && previous.status === 'preparing' ? running : undefined
                )
                if (active() && !saved.runs.some((r) => r.id === id && r.status === 'running')) {
                  throw new Error('leisure_message_not_admitted')
                }
              })
            : { ...run, status: 'withheld' }
          await book.revise(id, (previous) => {
            if (previous.status === 'withheld' && result.status === 'withheld') {
              return undefined
            }
            return result.status === 'pending' && !active()
              ? { ...result, status: 'skipped' }
              : result
          })
          if (result.status === 'pending') {
            if (active()) {
              publish(store, current, { kind: 'apply', run: result, revision })
            } else {
              await book.revise(id, (r) =>
                r.status === 'pending' ? { ...r, status: 'skipped' } : undefined
              )
            }
          }
          if (result.status !== 'withheld' && connected(store, current)) {
            const usage = await meterLeisure(ask.service, result)
            if (usage.providerId) {
              await book.revise(id, (latest) => ({ ...latest, ...usage }))
            }
          }
        }
      }
    } finally {
      current.busy = false
    }
    const latest = await book.read()
    checkCurrent()
    return latest
  }
  return state
}
