import { useState } from 'react'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { Button } from '@/components/ui/button'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { createMarkdownFenceTracker } from '../../../../../shared/markdown/markdown-fence-scanner'
import { stripInlineMarkdown } from '../../../../../shared/markdown/markdown-plain-inline'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { useOfficeInbox } from '../chat/inbox-store'
import { deliveryLinks, receiptLabel } from '../chat/room-receipts'
import { DeliveryUse } from '../DeliveryUse'
import type { KnowledgeContext } from '../knowledge/context'
import { lessonReceipts, type Seat } from './lesson'

type Props = {
  seat: Seat
  row: Delivery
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

export function Replies({ seat, row, onProject, onDelivery }: Props) {
  const [error, setError] = useState<string | null>(null)
  const { data, loadEarlier } = useBotGroupTranscript(seat.group, seat.threadId, true, setError)
  const { deliveries } = useOfficeInbox()
  const records = data ? lessonReceipts(data, seat, row, deliveries) : []
  if (error) {
    return <p role="alert">还没读到回执，可以回群核对。</p>
  }
  if (!data) {
    return <p role="status">翻找回执…</p>
  }
  return (
    <div className="space-y-1">
      {records.map((event) => (
        <div className="rounded-lg bg-muted p-2" key={event.id}>
          <div className="flex flex-wrap items-center gap-1">
            <strong className="mr-auto break-all">
              {event.name} · {receiptLabel(event.turn)}
            </strong>
            <Button size="xs" variant="link" onClick={() => onProject(seat.roomId)}>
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
              <DeliveryUse row={file} />
            </div>
          ))}
        </div>
      ))}
      {!records.length && <p className="text-muted-foreground">这页还没有相关回帖。</p>}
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

export function References({ source }: { source: KnowledgeContext }) {
  const lines = source.text.split('\n')
  return (
    <div className="scrollbar-sleek max-h-40 space-y-1 overflow-auto break-all">
      {source.references.map(({ sourceId, title, reference }, index) => (
        <details key={JSON.stringify([sourceId, reference])}>
          <summary className="cursor-pointer font-semibold">{title}</summary>
          <p className="py-1 whitespace-pre-wrap">{excerpt(lines[index + 1])}</p>
          <span className="text-muted-foreground">出处 · {reference}</span>
        </details>
      ))}
    </div>
  )
}
