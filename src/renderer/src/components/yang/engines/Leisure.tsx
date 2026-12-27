import { useEffect, useState, useSyncExternalStore } from 'react'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { useHostBots } from '@/lib/bot-catalog'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Company } from '../company/roster'
import type { Growth } from '../growth/profile'
import { leisureLooks } from '../expressions/looks'
import { openInOffice } from '../building/route'
import { useWorkOrders, worksEntry, workStatusLabel } from '../works'
import { pastimes } from './pastimes'
import {
  availableLeisureActions,
  completedTurns,
  freeForLeisure,
  registerLeisureActions
} from './leisure-actions'
import { departmentFacts, lastActivity, leisureSite } from './seat-request'
import type {
  LeisureNotice,
  LeisureOffer,
  LeisureRun,
  LeisureState
} from '../../../../../shared/yang-engines/leisure'
import type { UsageLine } from '../../../../../shared/yang-engines/ledger'
import { leisureTotal } from '../../../../../shared/yang-engines/leisure-usage'
import { useLeisureUsage } from './use-leisure-usage'
import { useLeisureEvents } from './use-leisure-events'

const listeners = new Set<() => void>()
type LeisureSnapshot = {
  owner?: string
  state?: LeisureState
  problem: string
  changing?: symbol
}
const empty: LeisureSnapshot = { problem: '' }
let snapshot = empty
function publish(next: LeisureSnapshot) {
  snapshot = next
  for (const fn of listeners) {
    fn()
  }
}
function receive(state: LeisureState) {
  publish({ ...snapshot, state, problem: '' })
}
function unavailable() {
  publish({ ...snapshot, problem: '无法核对娱乐状态，请重新打开办公楼。' })
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function useLeisure() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const ready = useAppStoreKey('workspaceSessionReady')
  const view = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => empty
  )
  useEffect(() => {
    if (!profile || !ready) {
      return
    }
    if (snapshot.owner !== profile) {
      publish({ ...empty, owner: profile })
    }
    const api = window.api
    if (!api.yangLeisure || !api.onYangLeisure) {
      unavailable()
      return
    }
    const stop = api.onYangLeisure((event) => {
      if (event.kind === 'state' && event.profile === profile && snapshot.owner === profile) {
        receive(event.state)
      }
    })
    const start = snapshot
    let live = true
    void api.yangLeisure({ action: 'read', profile }).then(
      (state) => {
        if (live && snapshot === start) {
          receive(state)
        }
      },
      () => {
        if (live && snapshot === start) {
          unavailable()
        }
      }
    )
    return () => {
      live = false
      stop()
    }
  }, [profile, ready])
  return ready && profile && profile === view.owner ? view : empty
}

async function toggle(profile: string | undefined, enabled: boolean) {
  if (!window.api.yangLeisure || snapshot.changing || !profile || snapshot.owner !== profile) {
    return
  }
  const request = Symbol()
  publish({ ...snapshot, changing: request })
  try {
    const state = await window.api.yangLeisure({ action: 'switch', enabled, profile })
    if (snapshot.changing === request) {
      receive(state)
    }
  } catch {
    if (snapshot.changing === request) {
      unavailable()
    }
  } finally {
    if (snapshot.changing === request) {
      publish({ ...snapshot, changing: undefined })
    }
  }
}

export function useLeisureRuntime(company: Company, growth: ReadonlyMap<string, Growth>) {
  const { state } = useLeisure()
  const orders = useWorkOrders()
  const offerFor = (person: Growth) => {
    const bot = company.bots.find((b) => b.id === person.id && b.hostId === 'local')
    if (
      !bot ||
      bot.paused ||
      !freeForLeisure(person) ||
      company.problem ||
      company.state !== 'ready' ||
      !company.groupsLoaded
    ) {
      return
    }
    const runs = snapshot.state?.runs ?? []
    const context = {
      person,
      company,
      growth,
      orders,
      site: leisureSite(company),
      completedTurns: completedTurns(person.id, runs)
    }
    const all = availableLeisureActions(context)
    const options = all
      .filter((o, index) => all.findIndex((a) => a.label === o.label) === index)
      .slice(0, 30)
    if (!options.length) {
      return
    }
    const offer: LeisureOffer = {
      botId: person.id,
      agent: bot.agent,
      mood: person.mood || '空闲',
      interests: [person.trait, ...person.interests].filter(Boolean).slice(0, 6),
      department: departmentFacts(context),
      previous: lastActivity(person.id, runs, orders),
      choices: options.map(({ id, kind, label, peerId }) => ({ id, kind, label, peerId }))
    }
    return { offer, options }
  }
  const eligible = useLatestHandler((botId: string) => {
    const person = growth.get(botId)
    return person && offerFor(person)
  })
  useLeisureEvents(
    growth,
    state,
    async (event: LeisureNotice, live, stale) => {
      const call = window.api.yangLeisure
      const { profile } = event
      if (
        !call ||
        !live() ||
        !state ||
        profile !== snapshot.owner ||
        !snapshot.state?.enabled ||
        snapshot.changing ||
        snapshot.problem
      ) {
        return
      }
      if (event.kind === 'ask') {
        const today = new Date().setHours(0, 0, 0, 0)
        const seen = new Set(snapshot.state.runs.filter((r) => r.at >= today).map((r) => r.botId))
        const offers = [...growth.values()]
          .filter((p) => !seen.has(p.id))
          .flatMap((p) => {
            const result = offerFor(p)
            return result ? [result.offer] : []
          })
        if (offers.length) {
          await call({
            action: 'offer',
            profile,
            ticket: event.ticket,
            offers: offers.slice(0, 256)
          })
        }
      }
      if (event.kind === 'apply') {
        const { run, revision } = event
        const selected = () => {
          const current = eligible(run.botId)
          return (
            current?.offer.agent === run.agent &&
            current.options.find(
              (c) =>
                c.kind === run.choice?.kind &&
                c.id === run.choice.id &&
                c.peerId === run.choice.peerId &&
                c.label === run.choice.label
            )
          )
        }
        const active = () =>
          live() &&
          snapshot.owner === profile &&
          !snapshot.changing &&
          !snapshot.problem &&
          !!snapshot.state?.enabled &&
          snapshot.state.revision === revision &&
          snapshot.state.runs.some((r) => r.id === run.id && r.status === 'pending') &&
          Boolean(selected())
        let receipt: string | undefined
        try {
          const choice = !stale && selected()
          if (choice && active()) {
            receipt = await choice.apply({ id: run.id, reason: run.reason ?? '', active })
          }
        } catch {
          receipt = undefined
        }
        await call({ action: 'ack', profile, id: run.id, receipt })
      }
    },
    (profile) => {
      if (snapshot.owner === profile) {
        unavailable()
      }
    }
  )
  useEffect(() => {
    const offLook = registerLeisureActions(leisureLooks)
    const offRest = registerLeisureActions(pastimes)
    return () => {
      offLook()
      offRest()
    }
  }, [])
}

const labels = {
  preparing: '准备中，尚未发出',
  withheld: '未发起',
  running: '已发出，正在执行',
  failed: '未完成',
  unknown: '结果待核对',
  rest: '决定休息',
  pending: '正在核对选择',
  skipped: '未执行选择',
  applied: '已执行'
}
type Props = {
  compact?: boolean
  personId?: string
  since?: number
  lines?: UsageLine[]
  work?: ReadonlySet<string>
}

function charge(run: LeisureRun) {
  if (run.status === 'withheld' || run.status === 'preparing') {
    return '未发起推理'
  }
  const tokens = run.tokens
  const price = run.usd?.toLocaleString('en-US', { maximumSignificantDigits: 5 })
  const estimate = price == null ? '费用未知' : `本次标价估算 $${price}`
  const count = tokens == null ? '用量未知' : `${tokens} 词元`
  return [run.model ?? '模型未知', count, estimate].join(' · ')
}

export function LeisureControl({ compact, personId, since = 0, lines, work }: Props = {}) {
  const { state, owner, changing, problem } = useLeisure()
  const bots = useHostBots('local')
  const orders = useWorkOrders()
  const name = (id: string) => bots.find((b) => b.id === id)?.name ?? id
  const [more, setMore] = useState(false)
  const runs = useLeisureUsage(state?.runs, lines, work).filter(
    (r) => (!personId || personId === r.botId) && r.at >= since
  )
  const total = leisureTotal(runs)
  const latest = runs[0]
  const summaryReason =
    compact && latest && !latest.choice && ['unknown', 'failed', 'withheld'].includes(latest.status)
      ? latest.reason
      : undefined
  const requested =
    latest?.status === 'applied' &&
    (latest.choice?.kind === 'design' ||
      latest.choice?.kind === 'produce' ||
      latest.choice?.kind === 'seat')
  const running = state?.runs.some((r) => r.status === 'running')
  return (
    <section className="min-w-0 space-y-2 rounded-md border p-3 text-sm" aria-label="娱乐用量">
      <label className="flex items-center justify-between gap-2 font-medium">
        允许全楼员工用模型玩乐
        <Switch
          checked={!!state?.enabled}
          disabled={!state || !!changing}
          aria-label="允许全楼员工用模型玩乐"
          onCheckedChange={(enabled) => toggle(owner, enabled)}
        />
      </label>
      <p className="text-xs text-muted-foreground" role="status">
        {problem ||
          (!state
            ? '正在核对…'
            : state.enabled
              ? '空闲时每人每天最多一次，全楼最多十二次，可能消耗额度。'
              : '已停发新请求，走动和工作照常。')}
        {running && !state?.enabled && ' 已发出的一轮仍在执行。'}
      </p>
      {state && !latest && <p className="text-xs">当前范围暂无娱乐记录</p>}
      {!compact && total.count > 0 && (
        <p className="text-xs">
          娱乐累计 · {total.tokens == null ? '用量未知' : `已核对 ${total.tokens} 词元`}
          {total.usd != null && ` · 已知标价估算 $${Number(total.usd.toPrecision(5))}`}
          {total.missingTokens > 0 && ` · ${total.missingTokens} 次用量未知`}
          {total.missingPrices > 0 && ` · ${total.missingPrices} 次费用未知`}
        </p>
      )}
      {latest && (
        <details open={!compact}>
          <summary className="cursor-pointer break-words text-xs">
            最近一次 · {name(latest.botId)} · {requested ? '已记下申请' : labels[latest.status]} ·{' '}
            {charge(latest)}
            {summaryReason && <span className="block">{summaryReason}</span>}
          </summary>
          <ul className="divide-y">
            {runs.slice(0, more ? runs.length : 5).map((r) => {
              const order = orders.find(
                (o) => o.source?.operationId === r.id && o.source.botId === r.botId
              )
              return (
                <li key={r.id} className="space-y-1 break-words py-2 text-xs">
                  <p>
                    {new Date(r.at).toLocaleString('zh-CN')} · {name(r.botId)} · {r.agent}
                  </p>
                  <p>
                    {order ? '已记下申请' : labels[r.status]} {r.choice?.label}{' '}
                    {r.choice?.kind === 'seat'
                      ? order && ` · ${order.target.label}`
                      : r.choice?.peerId && ` · ${name(r.choice.peerId)}`}
                  </p>
                  {r.reason && !(r.id === latest.id && summaryReason) && <p>{r.reason}</p>}
                  {order ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => openInOffice({ desk: 'company', entry: worksEntry(order.id) })}
                    >
                      查看工务单 · {workStatusLabel(order.status)}
                    </Button>
                  ) : (
                    r.receipt && <p title={r.receipt}>{r.receipt.split(' · ')[0]}</p>
                  )}
                  <p className="text-muted-foreground">{charge(r)}</p>
                </li>
              )
            })}
          </ul>
          {runs.length > 5 && (
            <Button type="button" variant="ghost" size="xs" onClick={() => setMore(!more)}>
              {more ? '收起' : `查看全部 ${runs.length} 次`}
            </Button>
          )}
        </details>
      )}
    </section>
  )
}
