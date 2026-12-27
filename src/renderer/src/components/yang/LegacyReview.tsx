import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Delivery } from '../../../../shared/yang-deliveries'
import { updateDesk } from './chat/inbox-store'

type Props = { row: Delivery; reload?: () => void }

async function reviewLegacy(
  { row, reload }: Props,
  digest: Delivery['reviewDigest'],
  setDigest: (value: Delivery['reviewDigest']) => void,
  setMessage: (value: string) => void,
  setBusy: (value: boolean) => void
) {
  const { id, room } = row
  setBusy(true)
  try {
    if (digest) {
      const rows = await updateDesk({ action: 'retainLegacy', id, room, digest })
      const saved = rows.find(
        (r) =>
          r.room === room &&
          r.operation === `${row.operation}#review-${row.id}-${digest}` &&
          r.sha256 === digest
      )
      if (!saved) {
        throw new Error('暂未核对到新版本，请刷新交付柜。')
      }
      setMessage(`另存版 ${saved.id.slice(-8)} 可在交付柜核对，原采用和用途保留在旧件。`)
    } else if (reload) {
      // Inline review must replace the entire snapshot, including the displayed text.
      reload()
    } else {
      const [observed] =
        (await window.api.yangDeliveries?.({ action: 'reviewLegacy', id, room })) ?? []
      if (!observed?.reviewDigest || observed.room !== room || observed.id !== id) {
        throw new Error('未能读取旧留版。')
      }
      setDigest(observed.reviewDigest)
      setMessage('请定位这一版，核对当前文件后再另存。')
    }
  } catch (error) {
    setDigest(undefined)
    setMessage(error instanceof Error ? error.message : '暂时无法核对旧稿。')
  } finally {
    setBusy(false)
  }
}

export function LegacyReview(props: Props) {
  const [digest, setDigest] = useState(props.row.reviewDigest)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const review = () => reviewLegacy(props, digest, setDigest, setMessage, setBusy)
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      <span>旧件未核验。另存只保留当前内容，需单独采用。</span>
      <Button size="xs" variant="outline" disabled={busy} onClick={() => void review()}>
        {digest ? '已核对，另存新留版' : '核对当前文件'}
      </Button>
      {message && <span role="status">{message}</span>}
    </div>
  )
}
