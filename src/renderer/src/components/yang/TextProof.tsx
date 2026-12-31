import { lazy, Suspense, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { deliveryTextKind, type Delivery } from '../../../../shared/yang-deliveries'
import { GameArt } from './illustration'

const TextProofReader = lazy(() => import('./TextProofReader'))

export function TextProof({ row, onOpen }: { row: Delivery; onOpen?: (row: Delivery) => void }) {
  const [open, setOpen] = useState(false)
  const kind = deliveryTextKind(row.filename)
  if (!kind) {
    return null
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          onOpen?.(row)
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="xs"
          variant="outline"
          aria-label={`读正文 ${row.filename} · 留版 ${row.id.slice(-8)}`}
        >
          <GameArt name="book" size={19} />
          读正文
        </Button>
      </DialogTrigger>
      <DialogContent
        data-yo-portal="proof"
        surface="yang-proof"
        className="flex min-h-0 flex-col overflow-hidden sm:max-w-4xl"
        aria-label="留版正文"
      >
        <DialogHeader className="min-w-0">
          <GameArt name="book" size={36} />
          <DialogTitle variant="filename" title={row.filename}>
            {row.filename}
          </DialogTitle>
          <DialogDescription className="break-words">
            {row.author} · {new Date(row.recorded).toLocaleString('zh-CN')} 收件 · 留版{' '}
            {row.id.slice(-8)} · 只读
          </DialogDescription>
        </DialogHeader>
        {open && (
          <Suspense fallback={<p role="status">正在打开正文…</p>}>
            <TextProofReader key={row.id} row={row} markdown={kind === 'markdown'} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  )
}
