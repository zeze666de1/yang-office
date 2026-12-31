import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { GameArt } from '../illustration'
import { needsOriginal, readOriginal, type ReceiptSource } from './receipt-full'
import { receiptSummary } from './receipt-summary'

const Reader = lazy(async () => ({ default: (await import('../TextProofReader')).Reader }))

type Copy = { text: string; title: string; source?: ReceiptSource }

export function ReceiptText({ text, title, source }: Copy) {
  const summary = useMemo(() => receiptSummary(text), [text])
  return (
    <>
      <p className="break-words whitespace-pre-wrap text-muted-foreground">{summary}</p>
      <ReceiptOriginal text={text} title={title} source={source} />
    </>
  )
}

function OriginalBody({ text, source }: Pick<Copy, 'text' | 'source'>) {
  const [full, setFull] = useState<string | null>()
  const lookup = needsOriginal(text, source)
  const { companyId, order, row } = source ?? {}
  useEffect(() => {
    if (!lookup || !companyId || !order || !row) {
      return
    }
    const controller = new AbortController()
    void readOriginal({ companyId, order, row }, controller.signal)
      .catch(() => null)
      .then((result) => {
        if (!controller.signal.aborted) {
          setFull(result ?? null)
        }
      })
    return () => controller.abort()
  }, [lookup, companyId, order, row])
  if (lookup && source && full === undefined) {
    return <p role="status">正在核对原回合…</p>
  }
  return (
    <>
      {lookup && !full && <p role="status">未能核实完整原文，以下仅为节选。</p>}
      <Reader text={full ?? text} markdown={false} />
    </>
  )
}

export function ReceiptOriginal({ text, title, source, close }: Copy & { close?: () => void }) {
  return (
    <Dialog defaultOpen={!!close} onOpenChange={(open) => !open && close?.()}>
      {!close && (
        <DialogTrigger asChild>
          <Button type="button" size="xs" variant="outline" aria-label={`查找完整原文 · ${title}`}>
            查找完整原文
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        data-yo-portal="proof"
        surface="yang-proof"
        className="flex min-h-0 flex-col overflow-hidden sm:max-w-4xl"
      >
        <DialogHeader className="min-w-0">
          <GameArt name="book" size={36} />
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {close && '原群已打开，当前页没有定位到原帖。'}
            工务回执 · 只读
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<p role="status">正在打开原文…</p>}>
          <OriginalBody
            key={
              source &&
              JSON.stringify([
                source.companyId,
                source.order.id,
                source.order.revision,
                source.row.turn.operationId,
                source.row.turn.sessionId,
                text
              ])
            }
            text={text}
            source={source}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  )
}
