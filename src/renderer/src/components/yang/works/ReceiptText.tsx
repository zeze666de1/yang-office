import { lazy, Suspense, useMemo } from 'react'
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
import { receiptSummary } from './receipt-summary'

const Reader = lazy(async () => ({ default: (await import('../TextProofReader')).Reader }))

type Copy = { text: string; title: string }

export function ReceiptText({ text, title }: Copy) {
  const summary = useMemo(() => receiptSummary(text), [text])
  return (
    <>
      <p className="break-words whitespace-pre-wrap text-muted-foreground">{summary}</p>
      <ReceiptOriginal text={text} title={title} />
    </>
  )
}

export function ReceiptOriginal({ text, title, close }: Copy & { close?: () => void }) {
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
            工务核对时的回执原文 · 只读
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<p role="status">正在打开原文…</p>}>
          <Reader text={text} markdown={false} />
        </Suspense>
      </DialogContent>
    </Dialog>
  )
}
