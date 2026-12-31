import { useState } from 'react'
import { FileText, FolderOpen, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { ArtProof } from '../../art/ArtProof'
import { TextProof } from '../../TextProof'
import { updateDesk } from '../../chat/inbox-store'
import type { Delivery } from '../../../../../../shared/yang-deliveries'
import type { Person } from '../../company/roster'
import type { Outfit } from '../../growth/wardrobe'
import type { NativeChatNoteMark } from '@/components/native-chat/media/notes/native-chat-media-notes'

import type { DeskKey } from './draft'

export type Clip = {
  title: string
  body: string
  ids: string[]
  actors?: string[]
  mark?: NativeChatNoteMark
}
export type StationProps = {
  scope: DeskKey
  rows: Delivery[]
  initial?: string
  members: Person[]
  outfits?: ReadonlyMap<string, Outfit>
  clips: Clip[]
  attach: (clip: Clip) => void
}

export function date(row: Delivery) {
  return new Date(row.recorded).toLocaleString('zh-CN', { hour12: false })
}
export function citation(row: Delivery) {
  return `「${row.filename}」 · ${row.author} · ${date(row)}`
}

// A colleague needs the saved version, not the mutable file from the original reply.
export async function handoffCopies(room: string, rows: Delivery[]) {
  return Promise.all(
    rows.map(async (row, index) => {
      const [copy] = await updateDesk({ action: 'reference', room, id: row.id })
      if (!copy?.fileReference || copy.id !== row.id || copy.room !== room) {
        throw new Error(`没有找到《${row.filename}》这份留版，请核对成品柜。`)
      }
      return `附件 ${index + 1} · ${citation(row).replaceAll('@', '＠')}\n${copy.fileReference}`
    })
  )
}

export function Reveal({ row }: { row: Delivery }) {
  const [busy, wait] = useState(false)
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={busy}
      aria-label={`定位留版 ${row.filename} · ${date(row)} · 留版 ${row.id.slice(-8)}`}
      onClick={async () => {
        wait(true)
        try {
          await updateDesk({ action: 'reveal', id: row.id })
        } catch {
          toast.error('没能定位这份留版，请在原话题核对。')
        }
        wait(false)
      }}
    >
      <FolderOpen />
      原件
    </Button>
  )
}

export function Edition({
  label,
  rows,
  value,
  set,
  exclude,
  hint = '选择本话题留版'
}: {
  label: string
  rows: Delivery[]
  value: string
  set: (id: string) => void
  exclude?: string
  hint?: string
}) {
  const row = rows.find((r) => r.id === value)
  return (
    <div className="min-w-0 space-y-1">
      <label className="grid min-w-0 gap-1 text-xs font-medium">
        {label}
        <select
          className="yo-select w-full min-w-0"
          aria-label={label}
          value={value}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">{rows.length ? hint : '本话题暂无留版'}</option>
          {value && !row && <option value={value}>这版已不可用，请重新选择</option>}
          {rows
            .filter((r) => r.id !== exclude)
            .map((r) => (
              <option value={r.id} key={r.id}>
                {r.filename} · {r.author} · {date(r)}
                {r.adopted ? ' · 已采用' : ''}
              </option>
            ))}
        </select>
      </label>
      {row && (
        <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 break-all">
            {row.author} · {date(row)}
          </span>
          <Reveal row={row} />
          <TextProof row={row} />
          <ArtProof row={row} rows={rows} />
        </div>
      )}
    </div>
  )
}

export function Attached({
  clips,
  remove,
  rows
}: {
  clips: Clip[]
  remove: (i: number) => void
  rows: Delivery[]
}) {
  if (!clips.length) {
    return null
  }
  return (
    <section className="space-y-2" aria-label="带去原话题的夹签">
      {clips.map((clip, i) => (
        <article
          key={JSON.stringify(clip)}
          className="ys-ticket rounded-lg border bg-card p-3 text-sm"
        >
          <header className="flex items-center gap-2">
            <FileText className="size-4 shrink-0" />
            <strong className="min-w-0 flex-1 break-all">{clip.title}</strong>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`撤下第${i + 1}张`}
              onClick={() => remove(i)}
            >
              <X />
            </Button>
          </header>
          <p className="mt-1 whitespace-pre-wrap break-all text-xs leading-relaxed">{clip.body}</p>
          {clip.ids.map((id) => {
            const r = rows.find((v) => v.id === id)
            return r ? (
              <div key={id} className="mt-1 flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 break-all">
                  {r.filename} · {r.author} · {date(r)}
                </span>
                <Reveal row={r} />
                <TextProof row={r} />
              </div>
            ) : (
              <p key={id} role="alert" className="text-xs text-destructive">
                这版已不可用，撤下后请重新选稿。
              </p>
            )
          })}
        </article>
      ))}
    </section>
  )
}
