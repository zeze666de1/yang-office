import { useIntlLocale } from '@/i18n/use-translate'
import { useMemo, useState } from 'react'
import { FolderOpen, MessageCircle, Users } from 'lucide-react'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { groupHistory } from '../../../../../shared/yang-company/collaboration'
import { GameArt } from '../illustration'
import { dress } from '../life/preferences'
import { Teaching, type LessonLinks } from './Teaching'
import { CrewEvidencePanel } from './CrewEvidencePanel'
import { ArtProof } from '../art/ArtProof'
import { updateDesk, useOfficeInbox } from '../chat/inbox-store'
import { openReceiptRoom } from '../works/receipt-visit'
import { receiptLabel } from '../chat/room-receipts'
import type { Experience, Growth, Edition } from './profile'

type Jump = { onProject: (id: string) => void; onDelivery?: (id: string, itemId: string) => void }

export function Works({
  card,
  initialAll = false,
  ...links
}: LessonLinks & { card: Growth; initialAll?: boolean }) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const locale = useIntlLocale()
  const { onProject, onDelivery } = links
  const [lesson, setLesson] = useState<string>()
  const [trouble, setTrouble] = useState(false)
  const [pending, setPending] = useState<string>()
  const [all, setAll] = useState(initialAll)
  const { deliveries } = useOfficeInbox()
  const versions = useMemo(
    () =>
      new Map(
        deliveries.filter((entry) => entry.person === card.id).map((entry) => [entry.id, entry])
      ),
    [deliveries, card.id]
  )
  const documents = all ? card.files : card.adopted
  const unadopted = card.files.length - card.adopted.length
  const reveal = async (file: Edition) => {
    if (pending) {
      return
    }
    setTrouble(false)
    setPending(file.id)
    try {
      await updateDesk({ action: 'reveal', id: file.id })
    } catch {
      setTrouble(true)
    }
    setPending(undefined)
  }
  if (!card.deliveriesKnown) {
    return <CrewEvidencePanel personId={card.id} onDelivery={onDelivery} onProject={onProject} />
  }
  return (
    <section className="space-y-2">
      <CrewEvidencePanel personId={card.id} onDelivery={onDelivery} onProject={onProject} />
      <div className="flex flex-wrap items-center gap-1">
        <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h4 className="font-semibold">
            {all ? '全部留版' : '代表作'} · {documents.length}
          </h4>
          {unadopted > 0 && (
            <span className="text-xs text-muted-foreground">未采用留版 · {unadopted}</span>
          )}
        </div>
        <Button variant="ghost" size="xs" aria-pressed={all} onClick={() => setAll((v) => !v)}>
          {all ? '只看采用' : '看全部留版'}
        </Button>
      </div>
      {trouble && (
        <p className="text-xs text-destructive" role="alert">
          未能定位这一版。去成品柜核对留版位置。
        </p>
      )}
      {unadopted > 0 && (
        <p className="text-xs text-muted-foreground">
          留版按版本计，可能包含项目原件。只有采用的版本才列为代表作。
        </p>
      )}
      {!card.files.length && (
        <p className="text-xs text-muted-foreground">
          交回的文件收进成品柜后，这里就有了第一件作品。
        </p>
      )}
      {documents.map((file) => {
        const room = card.rooms.find((r) => r.id === file.room)
        const original = versions.get(file.id)
        const pinned = card.keepsake?.id === file.id
        return (
          <article
            className="yang-growth-edition flex flex-wrap items-center gap-1 rounded-xl border bg-card p-3 text-card-foreground"
            key={file.id}
          >
            <span className="rounded-md bg-(--yang-parchment) px-2 py-1 text-xs font-semibold text-(--yang-ink)">
              {file.craft}
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <strong className="block break-all font-medium">{file.filename}</strong>
              <p className="text-xs text-muted-foreground">
                {file.adopted != null ? '采用' : '留版'} ·{' '}
                {new Date(file.adopted ?? file.recorded).toLocaleString(locale)} · 版号{' '}
                {file.id.slice(0, 8)}
              </p>
            </div>
            <Button
              variant="outline"
              size="xs"
              disabled={!!pending}
              onClick={() => void reveal(file)}
            >
              <FolderOpen />
              {pending === file.id ? '定位中' : '定位这一版'}
            </Button>
            {original?.adopted != null && onDelivery && (
              <Button
                variant={pinned ? 'secondary' : 'outline'}
                size="xs"
                aria-pressed={pinned}
                title={pinned ? '取下作品胸针，保留原装扮' : '点胸针就能翻回这一版，转正后也能带走'}
                onClick={() => dress(card.id, { keepsake: pinned ? undefined : file.id })}
              >
                <GameArt name="star" size={16} />
                {pinned ? '取下胸针' : '别到工牌'}
              </Button>
            )}
            {original && (
              <Button
                surface="office"
                variant="ghost"
                size="xs"
                aria-expanded={lesson === file.id}
                onClick={() => setLesson(lesson === file.id ? undefined : file.id)}
              >
                <GameArt name="book" size={16} />
                {lesson === file.id ? '收起带教' : '教这一招'}
              </Button>
            )}
            {original && <ArtProof row={original} rows={deliveries} />}
            {onDelivery && (
              <Button size="xs" variant="ghost" onClick={() => onDelivery(file.room, file.id)}>
                去成品柜
              </Button>
            )}
            <div className="basis-full text-xs">
              {room ? (
                <Button
                  className="max-w-full justify-start"
                  size="xs"
                  variant="link"
                  onClick={() =>
                    openReceiptRoom(
                      profile,
                      file.room,
                      onProject,
                      original?.room === file.room && original.operation === file.operation
                        ? original
                        : undefined
                    )
                  }
                >
                  <span className="truncate">{room.name}</span>
                </Button>
              ) : (
                <span className="text-muted-foreground">原群暂不可定位</span>
              )}
            </div>
            {original?.useNote && (
              <p className="w-full break-all text-xs">用途 · {original.useNote}</p>
            )}
            {original && lesson === file.id && <Teaching row={original} {...links} />}
          </article>
        )
      })}
    </section>
  )
}

function RoomRecord({
  room,
  group,
  card,
  all,
  select
}: {
  room: Experience
  group: BotGroup
  card: Growth
  all: ReadonlyMap<string, Growth>
  select: (id: string) => void
}) {
  const locale = useIntlLocale()
  const [error, setError] = useState<string | null>(null)
  const threadId = room.id === group.id ? undefined : room.id
  const { data, loadEarlier } = useBotGroupTranscript(group, threadId, true, setError)
  const rows = useMemo(() => {
    if (!data) {
      return []
    }
    const turns = groupHistory(data, group, threadId)
    const sources = new Map(
      data.messages
        .filter((m) => m.groupId === group.id && m.threadId === threadId)
        .flatMap((m) => m.turns.map((turn) => [turn.operationId, m] as const))
    )
    return turns.flatMap((row) => {
      const msg = sources.get(row.id)
      const askedBy = msg?.requester?.id
      const from = askedBy && !msg?.requester?.told && askedBy !== row.botId ? askedBy : undefined
      const toMe = row.botId === card.id
      if (!toMe && from !== card.id) {
        return []
      }
      const partner = from ? all.get(toMe ? from : row.botId) : undefined
      const statement = receiptLabel(row.turn)
      const action = partner ? (toMe ? '向我请教' : '我去请教') : ''
      return [{ id: row.id, partner, action, statement, at: msg?.createdAt }]
    })
  }, [data, group, threadId, card.id, all])
  if (error) {
    return (
      <p className="text-xs text-destructive" role="alert">
        本次没有读到协作回执，可回原群核对。
      </p>
    )
  }
  if (!data) {
    return <p className="text-xs text-muted-foreground">翻阅本群回执…</p>
  }
  return (
    <div className="space-y-1">
      {!rows.length && (
        <p className="text-xs text-muted-foreground">在已读记录里没找到本人的回合。</p>
      )}
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center gap-1 text-xs">
          {row.partner ? (
            <Button
              variant="link"
              size="inlineText"
              className="min-h-6 max-w-full"
              onClick={() => row.partner && select(row.partner.id)}
            >
              <span className="truncate">
                {row.action === '我去请教'
                  ? `${row.action}${row.partner.name}`
                  : `${row.partner.name}${row.action}`}
              </span>
            </Button>
          ) : (
            <span>本人回合</span>
          )}
          <span>{row.statement}</span>
          {row.at != null && (
            <span className="text-muted-foreground">
              · {new Date(row.at).toLocaleString(locale)}
            </span>
          )}
        </div>
      ))}
      {data.hasEarlier && (
        <Button size="xs" variant="outline" onClick={() => void loadEarlier()}>
          再往前翻
        </Button>
      )}
    </div>
  )
}

export function Journeys({
  card,
  all,
  groups,
  select,
  onProject,
  onCompany,
  onInvite
}: {
  card: Growth
  all: ReadonlyMap<string, Growth>
  groups: readonly BotGroup[]
  select: (id: string) => void
  onCompany: (id: string) => void
  onInvite?: (id: string) => void
} & Jump) {
  const [trace, setTrace] = useState<string>()
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h4 className="flex items-center gap-1 font-semibold">
          <Users className="size-4" />
          我的搭档
        </h4>
        {card.partners.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            两个人都在同一个群或话题留过作品。具体谁问谁，看下方协作回执。
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {card.deliveriesKnown
              ? '还没看到两个人在同一个群里留版。'
              : '等成品柜连上，再来找搭档。'}
          </p>
        )}
        {card.partners.map((p) => (
          <div className="flex flex-wrap items-center gap-1" key={p.id}>
            <Button
              size="sm"
              variant="secondary"
              className="max-w-full"
              onClick={() => select(p.id)}
            >
              <span className="truncate">
                {p.name} · {p.department}
              </span>
            </Button>
            <span className="text-xs text-muted-foreground">
              {p.rooms.length > 1 ? '老搭子' : '同桌留稿'}
            </span>
            {p.rooms.map((room) => (
              <Button
                className="max-w-full"
                key={room.id}
                variant="link"
                size="xs"
                onClick={() => onProject(room.id)}
              >
                <span className="truncate">{room.name}</span>
              </Button>
            ))}
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <h4 className="font-semibold">项目脚印</h4>
        {!card.rooms.length && (
          <Button size="sm" variant="outline" onClick={() => (onInvite ?? onCompany)(card.id)}>
            去组队
          </Button>
        )}
        {card.rooms.map((room) => {
          const group = groups.find((g) => g.id === room.groupId)
          const open = trace === room.id
          return (
            <article key={room.id} className="space-y-2 border-t pt-2">
              <div className="flex flex-wrap items-center gap-1">
                <div className="mr-auto min-w-0 basis-44">
                  <b className="block break-all font-medium">{room.name}</b>
                  <span className="text-xs text-muted-foreground">
                    {room.archived ? '已归档 · ' : ''}
                    {room.released
                      ? '已交接离席'
                      : room.lead
                        ? '主责'
                        : room.seated
                          ? '在组'
                          : '曾留稿'}
                    {room.files.length ? ` · ${room.files.length} 份留版` : ''}
                  </span>
                </div>
                {group && (
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-expanded={open}
                    onClick={() => setTrace(open ? undefined : room.id)}
                  >
                    {open ? '收起回执' : '协作回执'}
                  </Button>
                )}
                <Button size="xs" variant="outline" onClick={() => onProject(room.id)}>
                  <MessageCircle />
                  回原群
                </Button>
              </div>
              {group && open && (
                <RoomRecord card={card} room={room} group={group} all={all} select={select} />
              )}
            </article>
          )
        })}
      </section>
    </div>
  )
}
