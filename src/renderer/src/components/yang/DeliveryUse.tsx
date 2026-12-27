import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DELIVERY_USE_MAX, type Delivery } from '../../../../shared/yang-deliveries'
import { updateDesk } from './chat/inbox-store'
import { ReuseEditor } from './growth/ReuseEditor'

export function DeliveryUse({ row, origin }: { row: Delivery; origin?: Delivery }) {
  if (row.adopted == null) {
    return null
  }
  return (
    <>
      <UseNote
        key={JSON.stringify([row.id, row.adopted, row.useNote])}
        row={row}
        adopted={row.adopted}
      />
      <ReuseEditor key={JSON.stringify([row.id, row.adopted])} row={row} origin={origin} />
    </>
  )
}

function UseNote({ row, adopted }: { row: Delivery; adopted: number }) {
  const [editing, edit] = useState(false)
  const [text, setText] = useState(row.useNote ?? '')
  const [saving, setSaving] = useState(false)
  const cancel = () => {
    setText(row.useNote ?? '')
    edit(false)
  }
  const save = async () => {
    if (saving) {
      return
    }
    const value = text.trim()
    if (value === (row.useNote ?? '')) {
      cancel()
      return
    }
    setSaving(true)
    try {
      const rows = await updateDesk({
        action: 'useNote',
        id: row.id,
        adopted,
        previous: row.useNote ?? null,
        value
      })
      const newer = rows.find((item) => item.id === row.id)
      if (newer?.adopted === adopted && (newer.useNote ?? '') === value) {
        edit(false)
      } else {
        toast.error('没能核对这一版的用途。')
        void updateDesk({ action: 'list' }).catch(() => undefined)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '用途未保存。')
      void updateDesk({ action: 'list' }).catch(() => undefined)
    }
    setSaving(false)
  }
  return (
    <div
      className="flex w-full min-w-0 flex-wrap items-center gap-1 py-1 text-xs"
      data-use-version={row.id}
    >
      {editing ? (
        <>
          <Input
            autoFocus
            aria-label="用在了哪儿"
            placeholder="用在了哪儿？可留空"
            maxLength={DELIVERY_USE_MAX}
            density="compact"
            className="min-w-32 flex-1"
            value={text}
            disabled={saving}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.nativeEvent.isComposing) {
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                void save()
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                cancel()
              }
            }}
          />
          <Button type="button" size="xs" disabled={saving} onClick={() => void save()}>
            {saving ? '保存中…' : row.useNote && !text.trim() ? '清除用途' : '保存'}
          </Button>
          <Button type="button" size="xs" variant="ghost" disabled={saving} onClick={cancel}>
            取消
          </Button>
        </>
      ) : (
        <>
          {row.useNote && (
            <span role="status" className="min-w-0 break-all">
              用途 · {row.useNote}
            </span>
          )}
          <Button type="button" size="xs" variant="ghost" onClick={() => edit(true)}>
            {row.useNote ? '编辑用途' : '用在了哪儿？（选填）'}
          </Button>
        </>
      )}
    </div>
  )
}
