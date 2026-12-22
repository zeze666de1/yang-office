import { getIntlLocale } from '@/i18n/i18n'
import { useEffect, useState } from 'react'
import { FileCheck2, FolderOpen } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBotGroups } from '@/lib/bot-group-list'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { appStoreActions } from '@/store/actions'
import type { DeliveryRequest } from '../../../../shared/yang-deliveries'
import { updateDesk, useOfficeInbox } from './chat/inbox-store'
import { TextProof } from './TextProof'
import { DeliveryUse } from './DeliveryUse'
import { DeliveryVersion } from './DeliveryVersion'
import { ArtProof } from './art/ArtProof'

export default function DeliveryDesk({
  onProject,
  onPerson
}: {
  onProject: (id: string) => void
  onPerson: (id: string) => void
}) {
  const groups = useBotGroups().filter((g) => g.hostId === 'local')
  const { deliveries: rows } = useOfficeInbox()
  const [loaded, setLoaded] = useState(false)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  async function request(action: DeliveryRequest) {
    if (!window.api.yangDeliveries) {
      setError('请在桌面应用中取件。')
      return
    }
    try {
      await updateDesk(action)
      setLoaded(true)
      setError('')
      if (action.action === 'adopt') {
        toast.success(action.value ? '已记下这版的实际采用。' : '已撤销采用。')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  useEffect(() => {
    void request({ action: 'list' })
  }, [])
  const visible = rows.filter((r) =>
    [r.filename, r.author, r.original, r.useNote, ...(r.relays?.map((a) => a.author) ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase())
  )
  return (
    <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-4xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <FileCheck2 className="size-5" />
          <b>
            已收 {rows.length} 份 · 用上了 {rows.filter((r) => r.adopted !== null).length} 份
          </b>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => appStoreActions.openArtifactsPage()}
          >
            原生作品库
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void request({ action: 'list' })}>
            刷新
          </Button>
        </div>
        <Input
          aria-label="查找交付文件"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="搜文件、同事、用途或来源路径"
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {loaded && !visible.length && (
          <p className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            {filter
              ? '没找到匹配的文件。'
              : '还没收件。新交件将自动留版，旧稿可在原群的「本群交件」里手动收取。'}
          </p>
        )}
        {visible.map((r) => {
          const group = groups.find(
            (g) => g.id === r.room || g.threads?.some((t) => t.id === r.room)
          )
          return (
            <article key={r.id} className="rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-auto flex-wrap items-center gap-2">
                  <b className="min-w-0 break-all text-sm" title={r.original}>
                    {r.filename}
                  </b>
                  <DeliveryVersion row={r} rows={rows} />
                </div>
                <TextProof row={r} />
                <ArtProof row={r} rows={rows} />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void request({ action: 'reveal', id: r.id })}
                >
                  <FolderOpen />
                  定位这一版
                </Button>
                <Button
                  size="sm"
                  variant={r.adopted ? 'secondary' : 'default'}
                  onClick={() => void request({ action: 'adopt', id: r.id, value: !r.adopted })}
                >
                  {r.adopted ? '撤销采用' : '这版用上了'}
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <Button size="xs" variant="ghost" onClick={() => onPerson(r.person)}>
                  {r.author}
                </Button>
                {r.relays?.length ? (
                  <span>同版转交 · {[...new Set(r.relays.map((a) => a.author))].join('、')}</span>
                ) : null}
                {group && (
                  <Button size="xs" variant="ghost" onClick={() => onProject(r.room)}>
                    {group.name}
                    {r.room !== group.id && ' / '}
                    {r.room !== group.id && botGroupRoomLabel(group, r.room)}
                  </Button>
                )}
                <span>
                  收件于 {new Date(r.recorded).toLocaleString(getIntlLocale())} ·{' '}
                  {r.bytes.toLocaleString(getIntlLocale())} 字节
                </span>
                {r.adopted && (
                  <span> · {new Date(r.adopted).toLocaleDateString(getIntlLocale())} 已采用</span>
                )}
              </div>
              <DeliveryUse row={r} />
            </article>
          )
        })}
      </div>
    </div>
  )
}
