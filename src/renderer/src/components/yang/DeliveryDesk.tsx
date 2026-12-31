import { useIntlLocale } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { FileCheck2, FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBotGroups } from '@/lib/bot-group-list'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { appStoreActions } from '@/store/actions'
import { findBotGroupRoom } from '../../../../shared/bots/bot-group'
import { deliveryTextKind, type DeliveryRequest } from '../../../../shared/yang-deliveries'
import { updateDesk, useOfficeInbox } from './chat/inbox-store'
import { TextProof } from './TextProof'
import { DeliveryUse } from './DeliveryUse'
import { LegacyReview } from './LegacyReview'
import { DeliveryVersion } from './DeliveryVersion'
import { ArtProof } from './art/ArtProof'
import { openDeliveryNotice, useDeliveryTitles } from './building/preferences'
import { ChangeButton, ChangeMenu, type WorkTarget } from './studio'

export default function DeliveryDesk({
  groupId,
  onProject,
  onPerson
}: {
  groupId?: string
  onProject: (id: string) => void
  onPerson: (id: string) => void
}) {
  const locale = useIntlLocale()
  const groups = useBotGroups().filter((g) => g.hostId === 'local')
  const { deliveries: rows, deskLoaded } = useOfficeInbox()
  const [loaded, setLoaded] = useState(false)
  const [all, showAll] = useState(false)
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
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  useEffect(() => {
    void request({ action: 'list' })
  }, [])
  const scoped =
    groupId && !all
      ? rows.filter((r) => findBotGroupRoom(groups, r.room)?.group.id === groupId)
      : rows
  const visible = scoped.filter((r) =>
    [r.filename, r.author, r.original, r.useNote, ...(r.relays?.map((a) => a.author) ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase())
  )
  const titles = useDeliveryTitles(deskLoaded ? rows : null, visible)
  return (
    <div ref={titles} className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-4xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <FileCheck2 className="size-5" />
          {groupId && (
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                variant={all ? 'ghost' : 'secondary'}
                aria-pressed={!all}
                onClick={() => showAll(false)}
              >
                本项目
              </Button>
              <Button
                size="xs"
                variant={all ? 'secondary' : 'ghost'}
                aria-pressed={all}
                onClick={() => showAll(true)}
              >
                全部
              </Button>
            </div>
          )}
          <b role="status">
            已收 {scoped.length} 份 · 用上了 {scoped.filter((r) => r.adopted !== null).length} 份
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
              : groupId && !all
                ? '本项目暂无留版。可切到「全部」查看其他项目。'
                : '还没收件。新交件将自动留版，旧稿可在原群的「本群交件」里手动收取。'}
          </p>
        )}
        {visible.map((r) => {
          const group = findBotGroupRoom(groups, r.room)?.group
          const target: WorkTarget = {
            kind: 'delivery',
            id: r.id,
            label: r.filename,
            version: r.id,
            botId: r.person,
            groupId: group?.id,
            threadId: group && group.id !== r.room ? r.room : undefined
          }
          return (
            <article key={r.id} className="rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-auto flex-wrap items-center gap-2">
                  <b
                    className="min-w-0 break-all text-sm"
                    title={r.original}
                    data-delivery-name={r.id}
                  >
                    {r.filename}
                  </b>
                  <DeliveryVersion row={r} rows={rows} />
                </div>
                <TextProof row={r} onOpen={openDeliveryNotice} />
                <ArtProof row={r} rows={rows} onOpen={openDeliveryNotice} />
                <ChangeMenu target={target}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void request({ action: 'reveal', id: r.id })}
                  >
                    <FolderOpen />
                    定位这一版
                  </Button>
                </ChangeMenu>
                <ChangeButton target={target} />
                <Button
                  size="sm"
                  variant={r.adopted ? 'secondary' : 'default'}
                  disabled={!r.adopted && !r.sha256}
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
                  <span>
                    {r.relays.every((a) => a.person === r.person) ? '后续提及' : '同版转交'} ·{' '}
                    {[...new Set(r.relays.map((a) => a.author))].join('、')}
                  </span>
                ) : null}
                {group && (
                  <Button size="xs" variant="ghost" onClick={() => onProject(r.room)}>
                    {group.name}
                    {r.room !== group.id && ' / '}
                    {r.room !== group.id && botGroupRoomLabel(group, r.room)}
                  </Button>
                )}
                <span>
                  收件于 {new Date(r.recorded).toLocaleString(locale)} ·{' '}
                  {r.bytes.toLocaleString(locale)} 字节
                </span>
                {r.adopted && (
                  <span> · {new Date(r.adopted).toLocaleDateString(locale)} 已采用</span>
                )}
              </div>
              {r.integrity === 'legacy' &&
                (group && !deliveryTextKind(r.filename) ? (
                  <LegacyReview row={r} />
                ) : (
                  <p className="text-xs">旧件未核验。请读正文核对后另存，或定位这一版查看。</p>
                ))}
              {r.integrity === 'changed' && (
                <p role="alert" className="text-xs text-destructive">
                  留版缺失或内容已变，已暂停引用和复用统计。
                </p>
              )}
              <DeliveryUse row={r} />
            </article>
          )
        })}
      </div>
    </div>
  )
}
