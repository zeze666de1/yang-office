import { useState } from 'react'
import { Check, ClipboardList, FileText, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { date, type StationProps } from './editions'

export function Materials({
  rows,
  files,
  change
}: {
  rows: StationProps['rows']
  files: string[]
  change: (files: string[]) => void
}) {
  const [filter, search] = useState('')
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <ClipboardList className="size-4" />
        <b>原话题的版本</b>
        {!!rows.length && (
          <Input
            className="ml-auto max-w-52"
            aria-label="筛选稿件"
            placeholder="筛选稿件"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        )}
      </div>
      <div className="scrollbar-sleek max-h-48 overflow-y-auto">
        {rows
          .filter((d) => d.filename.includes(filter) || files.includes(d.id))
          .map((d) => (
            <button
              type="button"
              key={d.id}
              className="yo-contact w-full text-left aria-pressed:bg-accent"
              aria-pressed={files.includes(d.id)}
              onClick={() =>
                change(files.includes(d.id) ? files.filter((x) => x !== d.id) : [...files, d.id])
              }
            >
              <FileText className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{d.filename}</span>
              <span className="text-xs text-muted-foreground">{date(d)}</span>
              {files.includes(d.id) ? (
                <X className="size-4" />
              ) : (
                <Check className="size-4 text-muted-foreground" />
              )}
            </button>
          ))}
        {files
          .filter((id) => !rows.some((r) => r.id === id))
          .map((id) => (
            <button
              className="yo-contact"
              key={id}
              onClick={() => change(files.filter((f) => f !== id))}
            >
              <X />
              移除已失效的留版
            </button>
          ))}
        {!rows.length && (
          <p className="text-xs text-muted-foreground">还没收过件。发送前可以在群里附文件。</p>
        )}
      </div>
      {files.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          带上 {files.length} 条版本线索。需要文件内容时，在群里附上对应原件。
        </p>
      )}
    </div>
  )
}
