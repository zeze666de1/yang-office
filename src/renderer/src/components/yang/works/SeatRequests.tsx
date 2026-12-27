import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Choice, Field, Problem, box, explain, heading, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import { useSpace } from '../space'
import { seatRequest, seatVacancies } from './seating'
import { submitWorksRequest, useWorkOrders } from './store'

export function SeatRequests({
  company,
  select
}: {
  company: Company
  select: (id: string) => void
}) {
  const space = useSpace()
  const orders = useWorkOrders()
  const [choice, choose] = useState<string>()
  const [text, write] = useState('')
  const [problem, report] = useState<string | null>(null)
  const missing = seatVacancies(company, space)
  const target = missing.find((m) => m.key === choice) ?? missing.at(0)
  if (!target) {
    return null
  }
  const { place, id } = target
  const prior = orders.find(
    (o) =>
      o.intent === 'expand' &&
      o.target.roomId === place.id &&
      o.target.botId === id &&
      !['restored', 'declined', 'complete'].includes(o.status)
  )
  function submit() {
    try {
      const order =
        prior ??
        submitWorksRequest({
          description: text.trim() || '本人暂时没有工位，先核实可借的空座，没有再补一套桌椅。',
          target: seatRequest(place, id, company, space),
          intent: 'expand'
        })
      select(order.id)
    } catch (error) {
      report(explain(error))
    }
  }
  return (
    <section className={box}>
      <h3 className={heading}>还缺工位 · {missing.length} 处</h3>
      <Choice
        label="房间与同事"
        value={target.key}
        options={missing.map((m) => [m.key, m.label])}
        onChange={(key) => {
          choose(key)
          write('')
          report(null)
        }}
      />
      {!prior && (
        <Field label="希望怎么安排">
          <Textarea
            value={text}
            rows={2}
            maxLength={1000}
            onChange={(e) => write(e.target.value)}
            placeholder="先借现有空座，没有再加桌椅。"
          />
        </Field>
      )}
      <div className={row}>
        <Button
          size="sm"
          variant="outline"
          onClick={submit}
          disabled={!prior && (company.state !== 'ready' || !company.groupsLoaded)}
        >
          {prior ? '看原工位单' : '提工位需求'}
        </Button>
        <span className={hint}>按整间名册核对，存单后再交办。</span>
      </div>
      <Problem message={problem} />
    </section>
  )
}
