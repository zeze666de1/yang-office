import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { canReuse, currentUse } from '../../../../../shared/yang-crew'
import { DELIVERY_USE_MAX, type Delivery } from '../../../../../shared/yang-deliveries'
import { openInOffice } from '../building/route'
import { updateDesk, useOfficeInbox } from '../chat/inbox-store'
import { Picker } from '../knowledge/Picker'
import { recordReuse } from './crew'

type EditProps = { from: Delivery; to: Delivery; close: () => void }

async function saveReuse(
  { from, to, close }: EditProps,
  value: string | null,
  setBusy: (value: boolean) => void
) {
  setBusy(true)
  try {
    const rows = await recordReuse(from, to, value)
    const saved = rows.find((row) => row.id === to.id)
    const active = saved?.reuse?.find((u) => u.sourceId === from.id && u.revoked === null)
    if (!saved || (active?.change ?? null) !== value) {
      throw new Error('这次记录已经变化，请重新核对。')
    }
    toast.success(value ? '已关联两版成果，可到员工工牌查看。' : '已撤销关联，两版原件仍保留。')
    close()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '未能核对复用记录。')
    void updateDesk({ action: 'list' }).catch(() => undefined)
  } finally {
    setBusy(false)
  }
}

function Edit(props: EditProps) {
  const { from, to } = props
  const prior = to.reuse?.find((entry) => entry.sourceId === from.id && entry.revoked === null)
  const copy = !!from.sha256 && from.sha256 === to.sha256
  const invalid = [from, to].some((r) => !r.sha256 || r.integrity === 'changed')
  const [change, setChange] = useState(prior?.change ?? '')
  const [busy, setBusy] = useState(false)
  const save = async (value: string | null) => {
    if (busy) {
      return
    }
    return saveReuse(props, value, setBusy)
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="xs"
          variant="link"
          onClick={() => openInOffice({ desk: 'gallery', projectId: from.room, itemId: from.id })}
        >
          核对原版 · {from.id.slice(0, 8)}
        </Button>
        <span>
          {invalid
            ? '无法核对留版，只能撤销旧记录'
            : copy
              ? '原样借用，不计入方法复用'
              : '登记两版间的变化，传授回执另核'}
        </span>
      </div>
      <Input
        aria-label="这次具体用了什么"
        density="compact"
        placeholder="例如沿用了核对次序，补查了左右朝向"
        maxLength={DELIVERY_USE_MAX}
        disabled={busy}
        value={change}
        onChange={(event) => setChange(event.target.value)}
      />
      <div className="flex flex-wrap gap-1">
        <Button
          size="xs"
          disabled={busy || invalid || !change.trim() || change.trim() === prior?.change}
          onClick={() => void save(change.trim())}
        >
          {prior ? '保存修改' : copy ? '登记原样借用' : '确认这次用过'}
        </Button>
        {prior && (
          <Button size="xs" variant="outline" disabled={busy} onClick={() => void save(null)}>
            撤销复用
          </Button>
        )}
      </div>
    </>
  )
}

function Choices({ row, origin, close }: Props & { close: () => void }) {
  const { deliveries } = useOfficeInbox()
  const options = deliveries.filter((item) => canReuse(item, row))
  const [picked, pick] = useState(origin?.id ?? '')
  const from = options.find((item) => item.id === picked)
  if (!options.length) {
    return <p>还没有早于本次交件的已采用版本。试用、转发和留版不会计入复用。</p>
  }
  return (
    <div className="grid w-full gap-2 rounded-lg bg-muted p-2">
      <Picker
        label="这次沿用了哪一版"
        value={from?.id ?? ''}
        change={pick}
        choices={options.map((item) => ({
          id: item.id,
          name: [
            row.reuse?.some((u) => u.sourceId === item.id && u.revoked === null) && '已关联',
            item.author,
            item.filename,
            item.id.slice(0, 8)
          ]
            .filter(Boolean)
            .join(' · ')
        }))}
      />
      {from && (
        <Edit
          key={JSON.stringify([from.id, from.adopted, row.reuse?.map((u) => u.id)])}
          from={from}
          to={row}
          close={close}
        />
      )}
      <p className="text-muted-foreground">只登记实际用过的做法，不发到群里，也不重复计入业绩。</p>
    </div>
  )
}

type Props = { row: Delivery; origin?: Delivery }

export function ReuseEditor(props: Props) {
  const [open, setOpen] = useState(false)
  const { deliveries } = useOfficeInbox()
  const { row } = props
  const active = row.reuse?.filter((u) => u.revoked === null) ?? []
  return (
    <div className="text-xs">
      {active.map((use) => {
        const from = deliveries.find((d) => d.id === use.sourceId)
        if (!from) {
          return null
        }
        const type = currentUse(from, row, use)
          ? '两版登记'
          : from.integrity === 'verified' &&
              row.integrity === 'verified' &&
              from.sha256 === row.sha256
            ? '原样借用'
            : '待核'
        return (
          <div key={use.id} className="break-all">
            <p>
              {type} · {from.author} → {row.author} · {use.change}
            </p>
            {[from, row].map((entry) => (
              <Button
                key={entry.id}
                size="xs"
                variant="link"
                onClick={() =>
                  openInOffice({ desk: 'ledger', personId: entry.person, projectId: entry.room })
                }
              >
                {entry.id === from.id ? '原单' : '后单'}话题用量
              </Button>
            ))}
            <span className="text-muted-foreground">不另计收入，话题用量不按件分摊</span>
          </div>
        )
      })}
      <Button size="xs" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '收起登记' : active.length ? '修改或撤销登记' : '沿用了哪一版？'}
      </Button>
      {open && <Choices {...props} close={() => setOpen(false)} />}
    </div>
  )
}
