import { useState } from 'react'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { createMarkdownFenceTracker } from '../../../../../shared/markdown/markdown-fence-scanner'
import { stripInlineMarkdown } from '../../../../../shared/markdown/markdown-plain-inline'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { openReceiptRoom } from '../works/receipt-visit'
import { useOfficeInbox } from '../chat/inbox-store'
import { deliveryLinks, receiptLabel } from '../chat/room-receipts'
import { DeliveryUse } from '../DeliveryUse'
import type { KnowledgeContext } from '../knowledge/context'
import { lessonReceipts, type Seat } from './lesson'

type Props = {
  seat: Seat
  row: Delivery
  target?: Delivery
  onProject: (room: string) => void
  onDelivery?: (room: string, item: string) => void
}

// This is a display copy. Keep the original reply for attribution and file collection.
function receiptText(answer: string, turn: BotGroupTurn) {
  const fence = createMarkdownFenceTracker()
  const lines: string[] = []
  for (const line of answer.split(/\r\n?|\n/)) {
    const code = fence.insideFence
    fence.consume(line)
    if (code === fence.insideFence) {
      lines.push(code ? line : stripInlineMarkdown(line))
    }
  }
  const text = lines.join('\n')
  const paths = deliveryLinks(turn)
    .map((link) => link.path)
    .filter((path) => !text.includes(path))
  return [text, ...paths].join('\n')
}

export function Replies({ seat, row, target, onProject, onDelivery }: Props) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const [error, setError] = useState<string | null>(null)
  const { data, loadEarlier } = useBotGroupTranscript(seat.group, seat.threadId, true, setError)
  const { deliveries } = useOfficeInbox()
  const records = data ? lessonReceipts(data, seat, row, target ? [target] : deliveries) : []
  const visible = target
    ? records.filter((r) => r.files.length && r.turn.outcome === 'success' && !r.turn.error)
    : records
  if (error) {
    return <p role="alert">还没读到回执，可以回群核对。</p>
  }
  if (!data) {
    return <p role="status">翻找回执…</p>
  }
  return (
    <div className="space-y-1">
      {visible.map((event) => (
        <div className="rounded-lg bg-muted p-2" key={event.id}>
          {target && (
            <p className="break-all">
              已核对试用原帖和交件回合 · 第 {event.sequence} 条 · {event.id}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1">
            <strong className="mr-auto break-all">
              {event.name} · {receiptLabel(event.turn)}
            </strong>
            <Button
              size="xs"
              variant="link"
              onClick={() =>
                openReceiptRoom(profile, seat.roomId, onProject, {
                  person: event.botId,
                  operation: event.id,
                  post: {
                    id: event.postId,
                    sequence: event.sequence,
                    sessionId: event.turn.sessionId
                  }
                })
              }
            >
              回话题
            </Button>
          </div>
          {event.answer && (
            <p className="scrollbar-sleek max-h-52 overflow-auto whitespace-pre-wrap wrap-anywhere">
              {receiptText(event.answer, event.turn)}
            </p>
          )}
          {event.files.map((file) => (
            <div className="mt-1 border-t pt-1" key={file.id}>
              <div className="flex flex-wrap items-center gap-1">
                <span className="min-w-0 flex-1 break-all">
                  同回合{file.adopted == null ? '留版' : '采用件'} · {file.filename}
                </span>
                {onDelivery && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => onDelivery(file.room, file.id)}
                  >
                    看这一版
                  </Button>
                )}
              </div>
              {!target && <DeliveryUse row={file} origin={row} />}
            </div>
          ))}
        </div>
      ))}
      {!visible.length && (
        <p className="text-muted-foreground">
          {target ? '本页未核到对应试用回执，仅有两版登记。' : '这页还没有相关回帖。'}
        </p>
      )}
      {data.hasEarlier && (
        <Button variant="link" size="xs" onClick={() => void loadEarlier()}>
          再往前翻
        </Button>
      )}
    </div>
  )
}

// The native draft retains collectContext's quoted format. Render excerpts as inert display text.
function excerpt(line?: string): string {
  if (line) {
    try {
      const item: unknown = JSON.parse(line)
      if (
        item &&
        typeof item === 'object' &&
        'excerpt' in item &&
        typeof item.excerpt === 'string'
      ) {
        return item.excerpt
      }
    } catch {
      // A newer handoff format can still be checked in the original draft.
    }
  }
  return '请在群草稿中核对引用。'
}

export function References({
  source,
  only,
  choose
}: {
  source: KnowledgeContext
  only?: string
  choose?: (line: string) => void
}) {
  const lines = source.text.split('\n')
  return (
    <div className="scrollbar-sleek max-h-40 space-y-1 overflow-auto break-all">
      {source.references.map(({ sourceId, title, reference }, index) => (
        <details key={JSON.stringify([sourceId, reference])}>
          <summary className="cursor-pointer font-semibold">
            {only && only === lines[index + 1] ? '已选 · ' : ''}
            <span>{title}</span> · {sourceId}
          </summary>
          <p className="py-1 whitespace-pre-wrap">{excerpt(lines[index + 1])}</p>
          <span className="text-muted-foreground">出处 · {reference}</span>
          {choose && lines[index + 1] && (only || source.references.length > 1) && (
            <Button
              variant="link"
              size="xs"
              disabled={only === lines[index + 1]}
              onClick={() => choose(lines[index + 1])}
            >
              只带这一条
            </Button>
          )}
        </details>
      ))}
    </div>
  )
}
