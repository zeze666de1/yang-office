import { useIntlLocale } from '@/i18n/use-translate'
import { useState } from 'react'
import { FileCheck2, FolderOpen } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { receiptLabel } from '../chat/room-receipts'
import { updateDesk } from '../chat/inbox-store'
import { hint, row } from '../company/elements'
import { GameArt } from '../illustration'
import type { Destinations } from './Workpad'
import type { WorkshopItem } from './use-workshop'

const recordText =
  'scrollbar-sleek max-h-52 overflow-auto whitespace-pre-wrap leading-relaxed wrap-anywhere select-text'

export function Records({ item, onPerson, onProject }: Destinations & { item: WorkshopItem }) {
  const locale = useIntlLocale()
  const entries = (item.history ?? []).filter(
    (entry) => entry.turn.operationId !== item.report?.turn.operationId
  )
  const [limit, setLimit] = useState(3)
  if (!entries.length) {
    return (
      <p className={hint}>
        本页暂未找到关联试用。除群内已有明细外，另查最近 6 轮试用及本人回合，优先查试用。
      </p>
    )
  }
  return (
    <section className="space-y-2 border-t pt-3">
      <h4 className="text-sm font-semibold">试过以后 · {entries.length} 条</h4>
      {entries.slice(0, limit).map((entry) => (
        <details
          className="@container rounded-lg border bg-background p-2 text-xs"
          key={entry.turn.operationId}
        >
          <summary className="cursor-pointer leading-relaxed wrap-anywhere">
            {entry.trial && (
              <strong className="mr-2 inline-flex items-center gap-1 align-middle text-sm">
                <GameArt name="book" size={21} />
                对照样件
              </strong>
            )}
            {entry.turn.botName} · 第 {entry.post.sequence} 条{' '}
            <span className="inline-block text-muted-foreground">
              {new Date(entry.post.createdAt).toLocaleDateString(locale)} ·{' '}
              {receiptLabel(entry.turn)}
            </span>
            {entry.files.some((f) => f.adopted !== null) && ' · 同轮有成品被采用'}
          </summary>
          <div className="mt-2 space-y-2">
            {entry.trial ? (
              <>
                <div className="grid gap-2 @lg:grid-cols-2">
                  <div className="min-w-0 space-y-1 rounded-md border bg-card p-2">
                    <h5 className="font-semibold">原始输入</h5>
                    <p className={recordText}>{entry.post.text}</p>
                  </div>
                  <div className="min-w-0 space-y-1 rounded-md border bg-card p-2">
                    <h5 className="font-semibold">员工回帖</h5>
                    <p className={recordText}>{entry.answer || '还没读到本轮回帖。'}</p>
                  </div>
                </div>
                <p className={hint}>
                  {entry.files.length
                    ? `本轮收到 ${entry.files.length} 份文件。`
                    : '本轮未查到收件文件。'}
                  文件数只算收件，试用结果看回帖和原件。
                </p>
              </>
            ) : (
              entry.answer && <p className={recordText}>{entry.answer}</p>
            )}
            <p className={hint}>{entry.calls.length ? '本轮调用记录' : '未读到本轮调用明细。'}</p>
            {!!entry.calls.length && (
              <ul className="scrollbar-sleek max-h-32 space-y-1 overflow-auto">
                {entry.calls.map((call) => (
                  <li className="wrap-anywhere" key={call.itemId}>
                    {call.name} · {call.status}
                  </li>
                ))}
              </ul>
            )}
            {entry.files.map((file) => (
              <div key={file.id} className={row}>
                <FileCheck2 className="size-4" />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {file.filename} · {file.adopted !== null ? '已采用' : '已收件'}
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    void updateDesk({ action: 'reveal', id: file.id }).catch(() =>
                      toast.error('请到交付柜核对这份文件。')
                    )
                  }
                >
                  <FolderOpen />
                  定位这一版
                </Button>
              </div>
            ))}
            <div className={row}>
              <Button variant="ghost" size="xs" onClick={() => onProject(entry.room)}>
                看原群第 {entry.post.sequence} 条
              </Button>
              <Button variant="ghost" size="xs" onClick={() => onPerson(entry.turn.botId)}>
                问经办人
              </Button>
            </div>
          </div>
        </details>
      ))}
      {limit < entries.length && (
        <Button size="xs" variant="ghost" onClick={() => setLimit(limit + 5)}>
          再看几条
        </Button>
      )}
      <p className={hint}>
        收件与采用只对应这次回帖里的具体文件。工具是否执行成功，以原生调用记录为准。
      </p>
    </section>
  )
}
