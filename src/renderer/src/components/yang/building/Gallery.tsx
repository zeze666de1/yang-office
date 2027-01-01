import { useLayoutEffect, useRef, useState } from 'react'
import {
  CheckCheck,
  FileText,
  FolderOpen,
  Image as Picture,
  MessagesSquare,
  RotateCcw
} from 'lucide-react'
import { useKeepFloatingTerminalTriggerClear } from '@/components/floating-terminal/trigger/floating-terminal-trigger-keep-clear'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { formatBytesOneDecimal } from '../../../../../shared/text/format-bytes'
import { TextProof } from '../TextProof'
import { DeliveryUse } from '../DeliveryUse'
import { DeliveryVersion } from '../DeliveryVersion'
import { ChangeButton } from '../studio'
import { deliveryTarget } from '../studio/targets'
import { ArtProof } from '../art/ArtProof'
import { artworkLabel } from '../art/artwork-label'
import { updateDesk, useOfficeInbox } from '../chat/inbox-store'
import { usePicture } from './use-picture'
import { openDeliveryNotice, useDeliveryTitles } from './preferences'
import type { Navigate } from './places'

function RetainedVersion({ row, rows, go }: { row: Delivery; rows: Delivery[]; go: Navigate }) {
  const image = usePicture(row)
  const actions = useRef<HTMLDivElement>(null)
  useKeepFloatingTerminalTriggerClear(actions)
  const [working, lock] = useState(false)
  const [problem, report] = useState('')
  async function change(adopt: boolean) {
    lock(true)
    report('')
    try {
      await updateDesk(
        adopt
          ? { action: 'adopt', id: row.id, value: !row.adopted }
          : { action: 'reveal', id: row.id }
      )
    } catch (error) {
      report(error instanceof Error ? error.message : '没能打开这一版')
    }
    lock(false)
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-semibold" title={row.filename}>
          {artworkLabel(row, rows) ?? row.filename}
        </h3>
        <DeliveryVersion row={row} rows={rows} />
      </div>
      <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span>{row.author}</span>
        <span>{new Date(row.recorded).toLocaleString('zh-CN')}</span>
        <span>{formatBytesOneDecimal(row.bytes)}</span>
        <span role="status">{row.adopted != null && '已采用 · 已挂上纪念墙'}</span>
      </p>
      {problem && (
        <p role="alert" className="text-xs break-all text-destructive">
          {problem}
        </p>
      )}
      <DeliveryUse row={row} />
      <div className="yo-display relative grid min-h-32 flex-1 place-items-center overflow-hidden rounded-md border">
        {image?.url ? (
          <img
            className="absolute inset-0 size-full object-contain"
            src={image.url}
            alt={row.filename}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 p-3 text-center text-sm">
            <FileText className="size-10" />
            <span>{image?.problem || '取件可定位这一版的原文件'}</span>
          </div>
        )}
      </div>
      <div ref={actions} className="flex flex-wrap items-center gap-1">
        <Button size="sm" disabled={working} onClick={() => void change(false)}>
          <FolderOpen />
          取件
        </Button>
        <Button size="sm" variant="outline" onClick={() => go('group', { projectId: row.room })}>
          <MessagesSquare />
          回原话题
        </Button>
        <TextProof row={row} onOpen={openDeliveryNotice} />
        <ArtProof row={row} rows={rows} onOpen={openDeliveryNotice} />
        <ChangeButton target={deliveryTarget(row)} />
        <Button size="sm" variant="outline" onClick={() => go('growth', { personId: row.person })}>
          找作者
        </Button>
        <Button
          size="sm"
          className="ml-auto"
          variant={row.adopted ? 'outline' : 'secondary'}
          disabled={working}
          onClick={() => void change(true)}
        >
          {row.adopted ? (
            <>
              <RotateCcw />
              撤销采用
            </>
          ) : (
            <>
              <CheckCheck />
              实际用上了
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
type Props = { itemId?: string; go: Navigate; projectId?: string }
export default function Gallery({ itemId, go, projectId }: Props) {
  const { deliveries, deskLoaded } = useOfficeInbox()
  const [id, select] = useState(itemId)
  const [search, setSearch] = useState('')
  const defaultFilter =
    !itemId && projectId && deliveries.some((d) => d.room === projectId) ? 'here' : 'all'
  const [choice, choose] = useState<'all' | 'used' | 'here' | undefined>(
    deskLoaded ? defaultFilter : undefined
  )
  if (deskLoaded && choice === undefined) {
    choose(defaultFilter)
  }
  const filter = choice ?? defaultFilter
  const list = deliveries.filter(
    (d) =>
      (filter === 'all' || (filter === 'here' ? d.room === projectId : d.adopted)) &&
      [d.author, d.filename, d.useNote, artworkLabel(d, deliveries)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  )
  const row = list.find((d) => d.id === id) ?? list[0]
  const titles = useDeliveryTitles(deskLoaded ? deliveries : null, list, itemId)
  const selected = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [row?.id, filter, search])
  return (
    <div className="yo-gallery m-2 flex min-h-0 min-w-0 flex-1 gap-4 rounded-lg border bg-card p-2">
      <div className="flex min-h-0 w-60 min-w-0 flex-col gap-2">
        <div className="flex items-center gap-1">
          {(
            [
              ['all', '全部'],
              ['used', '纪念墙'],
              ['here', '本话题']
            ] as const
          ).map(([v, name]) =>
            v === 'here' && !projectId ? null : (
              <Button
                key={v}
                size="xs"
                variant={v === filter ? 'secondary' : 'ghost'}
                onClick={() => choose(v)}
              >
                {name}
              </Button>
            )
          )}
        </div>
        <Input
          value={search}
          aria-label="找稿件"
          placeholder="搜文件、作者或用途"
          onChange={(e) => setSearch(e.target.value)}
        />
        <div ref={titles} className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
          {list.map((d) => (
            <button
              type="button"
              key={d.id}
              ref={d.id === row?.id ? selected : undefined}
              className="yo-contact w-full text-left aria-pressed:bg-accent"
              aria-pressed={d.id === row?.id}
              onClick={() => {
                select(d.id)
                openDeliveryNotice(d)
              }}
            >
              {/\.(png|gif|jpe?g|webp)$/i.test(d.filename) ? (
                <Picture className="size-4 shrink-0" />
              ) : (
                <FileText className="size-4 shrink-0" />
              )}
              <span className="min-w-0">
                <span
                  className="block truncate text-sm"
                  title={d.filename}
                  data-delivery-name={d.id}
                >
                  {artworkLabel(d, deliveries) ?? d.filename}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs">
                  <DeliveryVersion row={d} rows={deliveries} />
                  {d.adopted != null && <span>已采用</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {d.author} · {new Date(d.recorded).toLocaleString('zh-CN')}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
      {row ? (
        <RetainedVersion key={row.id} row={row} rows={deliveries} go={go} />
      ) : (
        <div className="m-auto space-y-2 text-center text-sm">
          <p>
            {!deskLoaded
              ? '正在查看交付柜…'
              : filter === 'used'
                ? '实际用上哪一版，就把它挂上来。'
                : search
                  ? '没有找到匹配的版本。'
                  : '灯箱还空着。把任务和资料交给同事，收到的文件会在这里留版。'}
          </p>
          <Button size="sm" onClick={() => go('group', { projectId })}>
            去项目群
          </Button>
        </div>
      )}
    </div>
  )
}
