import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useIsNarrowerThan } from '@/components/rail-page/use-is-narrower-than'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { BotGroupChat, type BotGroupRoomTools } from '@/components/bots/BotGroupChat'
import { BotGroupOwnerTextContext } from '@/components/bots/BotGroupMessageList'
import { addressedGroupDraft, type RoomRouting } from '@/components/bots/bot-group-room-tools'
import { useBotGroupFollowUps } from '@/components/bots/use-bot-group-follow-ups'
import { ChatLanguage } from './ChatLanguage'
import { GroupPaper } from './GroupPaper'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/drafts/native-chat-draft-views'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import {
  botGroupQuotedReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import { useDirectory } from '../company/directory-store'
import { chatBadge } from '../company/badges'
import { useCompany } from '../company/roster'
import { staffLabel } from '../works/identity'
import { useWorkPostAction } from './use-work-post-action'
import { officeRouting } from './room-routing'
import { useRoomSourceDetails } from './room-source-details'
import { missedHandoff, roomProgress } from './room-receipts'
import { recoverRoomPost } from './room-post'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { Receipts, RoomStatus } from './Receipts'
import { ReceiptMessages } from './ReceiptMessages'
import { GroupDeliveries } from '../GroupDeliveries'
import { RoomTools } from './RoomTools'
import { roomRecipient } from './session-controls'
import { useRoomSignals, markRoomSeen } from './room-signals'
import { useOfficeInbox } from './inbox-store'

type ProjectProps = {
  roomId: string
  group: BotGroup
  roster: BotGroup
  people: readonly Bot[]
  select: (route: `dm:${string}` | `room:${string}`) => void
}

export default function ProjectChat(props: ProjectProps) {
  const { roomId, group } = props
  const worktreeId = folderWorkspaceKey(group.folderWorkspaceId)
  const tab = useAppStoreEntry('unifiedTabsByWorktree', worktreeId, (tabs) =>
    tabs?.find(
      (t) =>
        t.contentType === 'room' &&
        t.entityId === roomId &&
        (!t.executionHostId || t.executionHostId === group.hostId)
    )
  )
  const viewTab = useMemo(
    () => (tab ? { tabId: tab.id, worktreeId, conversation: `room:${roomId}` } : null),
    [tab, worktreeId, roomId]
  )
  const { directory } = useDirectory()
  const routing = useMemo(
    () => officeRouting(directory, props.roster, roomId, props.people),
    [directory, props.roster, roomId, props.people]
  )
  const project = useMemo(() => projectOf(directory, props.roster), [directory, props.roster])
  const ownerTextDetails = useRoomSourceDetails(group, project)
  const renderOwnerAction = useWorkPostAction(props.roster, roomId, props.select)
  const defaultId = routing.leadId ?? botGroupSingleRecipient('', group, props.people)
  const lead = props.people.find(
    (person) =>
      person.id === defaultId &&
      person.hostId === group.hostId &&
      !person.paused &&
      group.members.some((member) => member.botId === person.id) &&
      !isReleased(project, props.roster, person.id) &&
      (!routing.leadId || botGroupQuotedReplyDraft(person.id, '', group, props.people) !== null)
  )
  const { mode: followUps = 'steer', setMode } = useBotGroupFollowUps(group.hostId, roomId)
  const recoverPost = (messageId: string) =>
    recoverRoomPost(group, roomId === group.id ? undefined : roomId, messageId)
  return (
    <ChatLanguage tab={viewTab} lead={lead?.name} archived={Boolean(project.archivedAt)}>
      <BotGroupOwnerTextContext.Provider value={ownerTextDetails}>
        <BotGroupChat
          roomId={roomId}
          hostId={group.hostId}
          tabId={tab?.id ?? `office-room:${roomId}`}
          isVisible
          isFocusedGroup
          followUps={followUps}
          routing={routing}
          recoverPost={recoverPost}
          MessageList={ReceiptMessages}
          renderOwnerAction={renderOwnerAction}
          renderRoomTools={(tools) => (
            <RoomBar
              {...props}
              routing={routing}
              tools={tools}
              followUps={followUps}
              toggle={() => setMode(followUps === 'queue' ? 'steer' : 'queue')}
            />
          )}
        />
      </BotGroupOwnerTextContext.Provider>
    </ChatLanguage>
  )
}

function RoomBar({
  roomId,
  people,
  group,
  roster,
  select,
  routing,
  tools,
  followUps,
  toggle
}: ProjectProps & {
  tools: BotGroupRoomTools
  routing: RoomRouting
  followUps: 'queue' | 'steer'
  toggle: () => void
}) {
  const [open, setOpen] = useState(false)
  const company = useCompany()
  const { directory } = company
  const project = projectOf(directory, roster)
  const { sessions, sending, loading } = tools
  const notice = useRoomSignals().find((row) => row.room === roomId)
  const { requests } = useOfficeInbox()
  const question =
    requests.find((item) => (item.threadId ?? item.groupId) === roomId) ??
    notice?.questions?.find((q) => !project.archivedAt && !isReleased(project, roster, q.botId))
  useEffect(() => {
    if (
      !loading &&
      notice?.unread &&
      tools.messages.some((m) => (m.threadId ?? m.groupId) === roomId)
    ) {
      markRoomSeen(roomId)
    }
  }, [roomId, loading, notice, tools.messages])
  const refresh = useEffectEvent(() => tools.refresh())
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('online', recheck)
    return () => {
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('online', recheck)
    }
  }, [])
  const bar = useRef<HTMLDivElement>(null)
  const narrow = useIsNarrowerThan(bar, 790)
  const compact = useIsNarrowerThan(bar, 465)
  const progress = useMemo(() => roomProgress(tools.messages, sessions), [tools.messages, sessions])
  const members = group.members.map((m) => {
    const person = people.find((b) => b.id === m.botId)
    const session = sessions.get(m.sessionId)
    return {
      id: m.botId,
      person,
      released: isReleased(project, roster, m.botId),
      missed: missedHandoff(session, tools.messages, m.stoppedThroughSequence),
      work: progress.running.get(m.sessionId),
      working: progress.running.has(m.sessionId),
      interrupts: session?.steerInterrupts,
      waiting:
        question?.sessionId === m.sessionId || (session?.readCurrent && session.prompts.length > 0)
    }
  })
  const waiting = members.filter((m) => m.waiting)
  const active = members.filter((m) => m.working && !m.waiting)
  const guide = (id: string) => {
    const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + roomId
    const draft = readNativeChatDraftCache(scope)
    const addressed = addressedGroupDraft(group, people, draft, id, routing)
    if (addressed === null || botGroupSingleRecipient(addressed, group, people) !== id) {
      toast.error('草稿已有其他收件人，请先核对点名。')
      return
    }
    if (addressed !== draft) {
      writeNativeChatDraftCache(scope, addressed)
    }
    if (followUps !== 'steer') {
      toggle()
    }
    setOpen(false)
    tools.composerRef.current?.focus({ caretAtEnd: true })
    toast.info('直接说要改哪儿，发出后看回执。')
  }
  const recipient = roomRecipient(group, people, tools)
  const queuedOnly =
    recipient?.session?.readCurrent &&
    recipient.session.isWorking &&
    !recipient.session.prompts.length &&
    recipient.session.steerInterrupts &&
    followUps === 'steer'
  const ready = !loading && !sending && !tools.blocked
  const unavailable = !recipient
    ? '请用「找同事」点名一位同事。多位收件人时不会批量更改。'
    : project.archivedAt || isReleased(project, roster, recipient.person.id)
      ? '项目已归档或工位已交接。'
      : recipient.person.paused
        ? '该同事已暂停。'
        : !ready || !recipient.session?.readCurrent || recipient.session.sendOut
          ? '正在等待该同事的群会话就绪。'
          : undefined
  const selected = active.find((m) => m.id === recipient?.person.id)
  const speaker = selected ?? (active.length === 1 ? active[0] : undefined)
  const canGuide =
    speaker?.person &&
    !speaker.interrupts &&
    !speaker.released &&
    !speaker.person.paused &&
    !project.archivedAt
  const display = (bot?: Bot) => (bot ? chatBadge(company.people, bot) : '同事')
  const missed = members
    .filter((m) => m.person && !m.released && m.missed)
    .map((m) => display(m.person))
    .join('、')
  const activeName = display(speaker?.person)
  const idle = !recipient
    ? '群聊'
    : recipient.person.paused || isReleased(project, roster, recipient.person.id)
      ? '请换位同事'
      : `交给${display(recipient.person)}`
  const work = speaker?.work
  const action = work && progress.joined.has(work.operation) ? '本轮收到' : '在做'
  const status = waiting.length
    ? `等你答复 · ${waiting.map((m) => display(m.person)).join('、')}`
    : sending
      ? '正在发送…'
      : loading
        ? '正在读消息…'
        : project.archivedAt
          ? '项目已归档'
          : active.length > 1
            ? `${active.length} 人在做 · ${active.map((m) => display(m.person)).join('、')}`
            : speaker
              ? [action, activeName, work?.task].filter(Boolean).join(' · ')
              : progress.summary || idle
  return (
    <>
      <div
        ref={bar}
        data-yo-tools="group"
        className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 text-xs"
      >
        <RoomStatus status={status} question={question} />
        <Receipts tools={tools} missed={missed} />
        <GroupDeliveries key={roomId} room={roomId} tools={tools} agent={recipient?.person.agent} />
        {narrow && <div className="h-0 w-full" aria-hidden />}
        <RoomTools
          key={recipient?.id ?? 'unaddressed'}
          compact={compact}
          label={recipient ? `${display(recipient.person)} · 群聊` : '请点名一位同事'}
          agent={recipient?.person.agent}
          session={recipient?.session}
          composerRef={tools.composerRef}
          openDirect={recipient ? () => select(`dm:${recipient.person.id}`) : undefined}
          choose={() => setOpen(true)}
          attach={ready}
          unavailable={unavailable}
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="xs">
              找同事
            </Button>
          </PopoverTrigger>
          <PopoverContent data-yo-palette="chat" align="end" className="w-72 max-w-[90vw]">
            <div className="scrollbar-sleek max-h-80 overflow-y-auto p-2">
              <p className="px-2 py-1 text-xs text-muted-foreground">
                点名后在群里写，想私下聊就选「单聊」。
              </p>
              {members.map(
                ({ id, person, working, waiting, released, interrupts }) =>
                  person && (
                    <div key={id} className="flex items-center gap-1 p-1">
                      <span className="min-w-0 flex-1 truncate text-sm">{display(person)}</span>
                      <span className="text-xs text-muted-foreground">
                        {waiting
                          ? '待答'
                          : released
                            ? '已交接'
                            : working
                              ? '执行中'
                              : person.paused
                                ? '暂停'
                                : ''}
                      </span>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={
                          person.paused || released || Boolean(project.archivedAt) || sending
                        }
                        onClick={() => {
                          if (working && !interrupts && !waiting) {
                            guide(id)
                            return
                          }
                          setOpen(false)
                          tools.reply(id)
                        }}
                      >
                        {working && !interrupts && !waiting ? '插话' : '点名'}
                      </Button>
                      <Button variant="ghost" size="xs" onClick={() => select(`dm:${id}`)}>
                        单聊
                      </Button>
                    </div>
                  )
              )}
            </div>
          </PopoverContent>
        </Popover>
        {canGuide && speaker && !queuedOnly && followUps === 'steer' && (
          <Button
            size="xs"
            variant="outline"
            disabled={sending}
            title={`向${activeName}插话`}
            aria-label={`向${activeName}插话`}
            onClick={() => guide(speaker.id)}
          >
            插话
          </Button>
        )}
        {queuedOnly && (
          <Button
            size="xs"
            variant="outline"
            disabled={sending}
            onClick={toggle}
            aria-label="改为排队"
          >
            {narrow ? '排队' : '改为排队'}
          </Button>
        )}
        {(tools.stops.length > 0 || queuedOnly || followUps === 'queue') && (
          <Popover>
            <PopoverTrigger asChild>
              <Button size="xs" variant="ghost" aria-label="发送方式与停止" title="发送方式与停止">
                {followUps === 'queue' && '下轮发'}
                <ChevronDown />
              </Button>
            </PopoverTrigger>
            <PopoverContent data-yo-palette="chat" align="end" className="w-64 max-w-[90vw]">
              <div className="grid gap-2 p-3 text-xs">
                <p>
                  {queuedOnly
                    ? '这位同事不能中途接话，可以排到下一轮。'
                    : followUps === 'steer'
                      ? '会尝试插话，也可能另开一轮。发出后请看回执。'
                      : '这条消息会排到下一轮。'}
                </p>
                {!queuedOnly && (
                  <Button size="xs" variant="outline" disabled={sending} onClick={toggle}>
                    {followUps === 'steer' ? '改为排队' : '改为尝试插话'}
                  </Button>
                )}
                {tools.stops.length > 0 && (
                  <p>下方按人停止本话题的执行和排队工作。输入框旁的方块会停止本话题所有人。</p>
                )}
                {tools.stops.map((target) => {
                  const label = staffLabel(company, target.botId)
                  return label ? (
                    <Button
                      key={target.expectedMember.sessionId}
                      size="xs"
                      variant="ghost"
                      className="h-auto whitespace-normal break-all"
                      disabled={sending || loading}
                      onClick={() => tools.stop(target)}
                    >
                      停止{label}在本话题的工作
                    </Button>
                  ) : null
                })}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
      {roomId === group.id && <GroupPaper group={group} messages={tools.messages} />}
    </>
  )
}
