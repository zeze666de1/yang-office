import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Navigate } from '../building/places'
import { useOfficeAssets, type AssetLibrary } from '../assets'
import { Choice, explain } from '../company/elements'
import type { Company } from '../company/roster'
import { GameArt } from '../illustration'
import type { Piece, Space } from '../space'
import { useWorkOrders, worksEntry, type WorkOrder } from '../works'
import { seatVacancies } from '../works/seating'
import { prepareSeatReuse, readSeatReuse } from '../works/seat-reuse'

type Props = {
  piece: Piece
  reveal: boolean
  title: string
  space: Space
  company: Company
  go?: Navigate
}

function inspect({ piece, company, space }: Props, library: AssetLibrary) {
  try {
    return readSeatReuse(piece.instanceId, company, space, library)
  } catch (error) {
    return { reason: explain(error) }
  }
}

export function SeatReuse(props: Props) {
  const { piece, go } = props
  const library = useOfficeAssets()
  const orders = useWorkOrders()
  const [ready, loaded] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    let current = true
    void library?.ready().then(
      () => current && loaded('ready'),
      () => current && loaded('failed')
    )
    return () => {
      current = false
    }
  }, [library])
  // Read the subscribed revision outside the conditional. The library keeps its identity
  // across previews and grants, so memoizing on the library alone would keep a stale choice.
  const revision = library?.revision
  const order = orders.find((o) => o.id === piece.origin?.orderId)
  const checked =
    ready === 'ready' && library && go && revision !== undefined && order
      ? inspect(props, library)
      : undefined
  const source = ready === 'failed' ? { reason: '无法核对桌椅的共用范围，请重新打开。' } : checked
  // A revoked or replaced source must discard the unconfirmed choice, even if shared again.
  return (
    <SeatControls
      {...props}
      key={JSON.stringify(source)}
      source={source}
      library={library}
      order={order}
    />
  )
}

type Controls = Props & {
  library: AssetLibrary | null
  source: ReturnType<typeof readSeatReuse>
  order?: WorkOrder
}

function SeatControls(props: Controls) {
  const { piece, title, space, company, go, reveal, source, library, order } = props
  const [opened, toggle] = useState(false)
  const [choice, select] = useState('')
  const [problem, report] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLDivElement>(null)
  const pattern = source && 'ref' in source ? source : undefined
  const installed =
    order &&
    [order, ...order.history].find((o) => o.installation?.instanceIds.includes(piece.instanceId))
  const groupId = installed?.posted?.groupId
  const active = !!pattern && opened
  const options = active ? seatVacancies(company, space, pattern.ref.sourceRoomId) : []
  const target = options.find((item) => item.key === choice)
  const available = !!source
  useLayoutEffect(() => {
    if (available && reveal) {
      panel.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [available, reveal])
  useLayoutEffect(() => {
    if (active) {
      form.current?.scrollIntoView({ block: problem ? 'end' : 'center' })
    }
  }, [active, problem])
  if (!source && !installed) {
    return null
  }
  function prepare() {
    if (!pattern || !target || !go) {
      return
    }
    try {
      const draft = prepareSeatReuse(
        pattern.ref,
        target.place.id,
        target.id,
        company,
        space,
        library
      )
      go('company', { entry: worksEntry(draft.id) })
    } catch (error) {
      report(explain(error))
    }
  }
  return (
    <div ref={panel} className="ys-reuse">
      <div className="ys-row">
        {pattern && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={active}
            disabled={!go}
            onClick={() => {
              toggle(!active)
              select('')
              report('')
            }}
          >
            <GameArt name="build" size={21} />
            {active ? '收起借用' : '借用这套摆法'}
          </Button>
        )}
        {order && installed && (
          <Button
            size="sm"
            variant="outline"
            disabled={!go}
            onClick={() => go?.('company', { entry: worksEntry(order.id) })}
          >
            <GameArt name="file" size={21} />
            看工位单
          </Button>
        )}
        {groupId && company.groups.some((g) => g.id === groupId) && (
          <Button
            size="sm"
            variant="outline"
            disabled={!go}
            onClick={() => go?.('ledger', { projectId: groupId, personId: undefined })}
          >
            <GameArt name="cost" size={21} />
            查项目用量
          </Button>
        )}
      </div>
      {!go && <p>先保存或撤销本次布置，再从已摆好的桌椅借用。</p>}
      {source && 'reason' in source && <p role="status">{source.reason}</p>}
      {active && (
        <div ref={form} className="ys-reuse-form">
          <strong>
            {title} · 安装第 {pattern.ref.sourceOrderRevision} 版 · {pattern.summary}
          </strong>
          <p>只借规格和摆法。原桌椅、同事、工具和文件留在原处。</p>
          {options.length ? (
            <>
              <Choice
                label="借给哪间房的同事"
                value={target?.key ?? '-'}
                options={[
                  ['-', '请选择缺座同事'],
                  ...options.map((item): [string, string] => [item.key, item.label])
                ]}
                onChange={(key) => {
                  select(key)
                  report('')
                }}
              />
              <div className="ys-row">
                <Button size="sm" disabled={!target} onClick={prepare}>
                  <GameArt name="pen" size={20} />
                  存单去工务间
                </Button>
                {problem ? <span role="alert">{problem}</span> : <span>仅存草稿，尚未交办。</span>}
              </div>
            </>
          ) : (
            <p role="status">其他办公室和项目房暂时没有缺座的在岗同事。</p>
          )}
        </div>
      )}
    </div>
  )
}
