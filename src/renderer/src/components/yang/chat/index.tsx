import { useMemo, useState, Suspense } from 'react'
import { chatBadge } from '../company/badges'
import { useCompany } from '../company/roster'
import { ArrowLeft, Users, UserRound, MessageSquarePlus } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { ItemSheet } from './ItemSheet'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { LazyBotGroupMembersDialog } from '@/components/bots/lazy-bot-dialogs'
import { botErrorText } from '@/components/bots/bot-presentation'
import { useBots, useBotHomeWorkspaces, refreshBotHost } from '@/lib/bot-catalog'
import { useBotGroups, refreshBotHostGroups } from '@/lib/bot-group-list'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import {
  LOCAL_EXECUTION_HOST_ID,
  getRepoExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { findBotGroupRoom, botGroupRoom } from '../../../../../shared/bots/bot-group'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { NewTopic } from './ProjectContext'

const DirectChat = lazy(() => import('./DirectChat'))
const ProjectChat = lazy(() => import('./ProjectChat'))

export type OfficeChatProps = {
  groupId?: string
  threadId?: string
  botId?: string
  personId?: string
  projectId?: string
  onPerson?: (id: string) => void
  onProject?: (id: string) => void
  onClose: () => void
}

export default function OfficeChat(props: OfficeChatProps): React.JSX.Element {
  const room = props.threadId ?? props.groupId ?? props.projectId
  const bot = props.botId ?? props.personId
  const target = room ? `room:${room}` : bot ? `dm:${bot}` : ''
  return (
    <ChatWorkspace
      key={props.onPerson && props.onProject ? 'managed' : target}
      initial={target}
      {...props}
    />
  )
}

function ChatWorkspace({
  initial,
  groupId,
  threadId,
  onClose,
  onPerson,
  onProject
}: OfficeChatProps & { initial: string }) {
  const bots = useBots()
  const { people: badges } = useCompany()
  const groups = useBotGroups()
  const people = useMemo(() => bots.filter((b) => b.hostId === LOCAL_EXECUTION_HOST_ID), [bots])
  const rooms = useMemo(() => groups.filter((g) => g.hostId === LOCAL_EXECUTION_HOST_ID), [groups])
  const homes = useBotHomeWorkspaces(people, rooms)
  const unread = new Set(
    homes
      .filter((h) => getRepoExecutionHostId(h) === LOCAL_EXECUTION_HOST_ID && h.isUnread)
      .map((h) => h.id)
  )
  const ready = useAppStoreKey('workspaceSessionReady')
  const [internal, setRoute] = useState(initial)
  const route = onPerson && onProject ? initial : internal
  const [dialog, setDialog] = useState<'new' | 'edit' | null>(null)
  const [items, setItems] = useState(false)
  const [lastRoom, setLastRoom] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const roomId = route.startsWith('room:') ? route.slice(5) : ''
  const found = roomId ? findBotGroupRoom(rooms, roomId) : null
  const place =
    route === initial &&
    ((groupId && found?.group.id !== groupId) || (threadId && found?.threadId !== threadId))
      ? null
      : found
  const person = people.find((b) => route === `dm:${b.id}`)
  const group = place?.group
  const topic = place?.threadId ? botGroupRoomLabel(place.group, place.threadId) : undefined
  const title = topic && group ? `${group.name} · ${topic}` : undefined
  const ordinal = topic?.match(/ · \d+$/u)?.[0] ?? ''
  const select = (next: string) => {
    if (group && next.startsWith('dm:')) {
      setLastRoom(route)
    }
    setError('')
    if (next.startsWith('dm:')) {
      onPerson?.(next.slice(3))
    } else if (next.startsWith('room:')) {
      onProject?.(next.slice(5))
    }
    setRoute(next)
  }
  const refresh = async () => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    setError('')
    try {
      await Promise.all([
        refreshBotHost(LOCAL_EXECUTION_HOST_ID),
        refreshBotHostGroups(LOCAL_EXECUTION_HOST_ID),
        appStoreActions.fetchFolderWorkspaces({ runtimeEnvironmentId: null })
      ])
    } catch (cause) {
      setError(botErrorText(cause))
    }
    setRefreshing(false)
  }

  return (
    <section
      aria-label="工作会话"
      className="flex h-full min-h-0 min-w-0 flex-col bg-background text-foreground"
      data-office-chat={route}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1.5">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft />
          收起
        </Button>
        <Select value={person || group ? route : ''} onValueChange={select}>
          <SelectTrigger
            aria-label={title ? `切换项目群或单聊 · ${title}` : '切换项目群或单聊'}
            title={title}
            className="@container/room-picker h-8 min-w-28 flex-1 overflow-hidden *:data-[slot=select-value]:min-w-0"
          >
            <SelectValue placeholder="选择项目群或同事">
              {topic ? (
                <span className="flex min-w-0">
                  <span className="truncate">
                    <span className="hidden @[16rem]/room-picker:inline">{group?.name} · </span>
                    {ordinal ? topic.slice(0, -ordinal.length) : topic}
                  </span>
                  {ordinal && <span className="shrink-0 whitespace-pre">{ordinal}</span>}
                </span>
              ) : undefined}
            </SelectValue>
          </SelectTrigger>
          <SelectContent data-yo-palette="chat">
            {rooms.length > 0 && (
              <SelectGroup>
                <SelectLabel>项目群</SelectLabel>
                {rooms.flatMap((g) => [
                  <SelectItem key={`room:${g.id}`} value={`room:${g.id}`}>
                    <Users />
                    {g.name}
                    {unread.has(g.folderWorkspaceId) ? ' · 未读' : ''}
                  </SelectItem>,
                  ...(g.threads ?? []).map((thread) => {
                    const label = `${g.name} · ${botGroupRoomLabel(g, thread.id)}`
                    return (
                      <SelectItem
                        key={`room:${thread.id}`}
                        value={`room:${thread.id}`}
                        aria-label={label}
                      >
                        {label}
                      </SelectItem>
                    )
                  })
                ])}
              </SelectGroup>
            )}
            {people.length > 0 && (
              <SelectGroup>
                <SelectLabel>本人单聊</SelectLabel>
                {people.map((b) => (
                  <SelectItem key={b.id} value={`dm:${b.id}`}>
                    <UserRound />
                    {chatBadge(badges, b)}
                    {b.paused ? ' · 已暂停' : ''}
                    {unread.has(b.folderWorkspaceId) ? ' · 未读' : ''}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        {person && lastRoom && (
          <Button size="sm" variant="ghost" onClick={() => select(lastRoom)}>
            回原群
          </Button>
        )}
        {(group || person) && (
          <Button size="sm" variant="ghost" onClick={() => setItems(true)}>
            事项与待答
          </Button>
        )}
        {group && <NewTopic key={route} room={group} onOpen={(id) => select(`room:${id}`)} />}
        {group && (
          <Button size="sm" variant="ghost" onClick={() => setDialog('edit')}>
            群设置
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={!people.length}
          onClick={() => setDialog('new')}
        >
          <MessageSquarePlus />
          建群
        </Button>
      </div>
      <div className="min-h-0 min-w-0 flex-1">
        <Suspense
          fallback={
            <div role="status" className="p-4 text-sm">
              正在打开会话…
            </div>
          }
        >
          {ready && place ? (
            <ProjectChat
              key={route}
              roomId={roomId}
              group={botGroupRoom(place.group, place.threadId)}
              roster={place.group}
              people={people}
              onPerson={(id) => select(`dm:${id}`)}
            />
          ) : ready && person ? (
            <DirectChat
              key={`${route}:${person.agent}:${person.chatSessionId ?? ''}`}
              bot={person}
              label={chatBadge(badges, person)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-sm">
              <p role="status">
                {!ready
                  ? '正在恢复工作区…'
                  : route
                    ? '暂未找到这段原会话。请刷新名册，或从列表选择其他对话。'
                    : !rooms.length && !people.length
                      ? '暂未读到本机同事和项目群。'
                      : '选择项目群交办，或找一位同事单聊。'}
              </p>
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => void refresh()}
                disabled={refreshing}
              >
                {refreshing ? '正在刷新…' : '刷新名册'}
              </Button>
            </div>
          )}
        </Suspense>
      </div>
      {items && (group || person) && (
        <ItemSheet group={group} person={person} close={() => setItems(false)} />
      )}
      {dialog && (dialog === 'new' || group) && (
        <LazyBotGroupMembersDialog
          group={dialog === 'edit' ? group : undefined}
          availableBots={people}
          onClose={() => setDialog(null)}
          onCreated={(created) => select(`room:${created.id}`)}
        />
      )}
    </section>
  )
}
