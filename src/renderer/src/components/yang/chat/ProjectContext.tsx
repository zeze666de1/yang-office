import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useBotGroups } from '@/lib/bot-group-list'
import { readHostBots } from '@/lib/bot-catalog-snapshot'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import type { StructuredRoomTools } from '@/components/native-chat/native-chat-view-types'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { projectOf, isReleased } from '../../../../../shared/yang-company/directory'
import { currentDirectory, useDirectory } from '../company/directory-store'
import { addThread, checkRoom } from '../company/native-group'
import { prepareEmptyGroupDraft } from '../company/project-draft'
import { newTopicText, recoverRoomPost, unstartedRecipient } from './room-post'
import { getKnowledgeContext } from '../knowledge/context'

function useRoomAction() {
  const active = useRef<AbortController | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => () => active.current?.abort(), [])
  const run = async (task: (signal: AbortSignal) => Promise<void>) => {
    if (active.current) {
      return
    }
    const request = new AbortController()
    active.current = request
    setPending(true)
    try {
      await task(request.signal)
    } catch (error) {
      if (!request.signal.aborted) {
        toast.error(error instanceof Error ? error.message : '未能确认原群，请刷新后核对。')
      }
    }
    active.current = null
    if (!request.signal.aborted) {
      setPending(false)
    }
  }
  return { run, pending }
}

export function NewTopic({
  room,
  onOpen,
  from
}: {
  room: BotGroup
  onOpen?: (id: string) => void
  from?: BotGroupMessage
}) {
  const { run, pending } = useRoomAction()
  const { directory } = useDirectory()
  const project = projectOf(directory, room)
  const t = useTranslate()
  const recipient = from && unstartedRecipient(from)
  if (
    room.remoteMembers?.length ||
    project.archivedAt ||
    (from && (!recipient || isReleased(project, room, recipient.botId)))
  ) {
    return null
  }
  return (
    <Button
      type="button"
      size={from ? 'xs' : 'sm'}
      variant={from ? 'outline' : 'ghost'}
      title={
        from
          ? t(
              'yangOffice.chat.draftHint',
              'Copy the message and attachments to a new topic in this group for review.'
            )
          : undefined
      }
      disabled={pending}
      onClick={() =>
        void run(async (signal) => {
          const original = from && (await recoverRoomPost(room, from.threadId, from.id))
          if (from) {
            signal.throwIfAborted()
            if (
              !original ||
              !recipient ||
              unstartedRecipient(original)?.operationId !== recipient.operationId ||
              original.text !== from.text
            ) {
              throw new Error(
                t(
                  'yangOffice.work.assignmentChanged',
                  'The original assignment has changed. Check this message again.'
                )
              )
            }
            newTopicText(room, original, readHostBots(room.hostId))
          }
          const { group, threadId } = await addThread(room, directory, signal)
          signal.throwIfAborted()
          if (original) {
            try {
              await prepareEmptyGroupDraft({ directory, threadId }, signal, async () => ({
                group,
                text: newTopicText(group, original, readHostBots(group.hostId), threadId),
                images: original.images?.map(({ path }) => ({
                  path,
                  id: createNonSecureContextUuid()
                }))
              }))
              toast.success(
                t(
                  'yangOffice.chat.draftReady',
                  'Draft created. Check the message, recipient and attachments before sending.'
                )
              )
            } catch (error) {
              signal.throwIfAborted()
              toast.error(
                error instanceof Error
                  ? error.message
                  : t(
                      'yangOffice.chat.draftMissing',
                      'Could not copy the draft. The original message is still in the group.'
                    )
              )
            }
          }
          signal.throwIfAborted()
          if (onOpen) {
            onOpen(threadId)
          } else {
            await openBotGroup(group, threadId)
          }
        })
      }
    >
      {pending
        ? '正在新建…'
        : from
          ? t('yangOffice.chat.continueInTopic', 'Draft in new topic')
          : '新话题'}
    </Button>
  )
}

// A direct chat has no implicit project. Only a deliberate choice can add private context.
export function ProjectContext({
  personId,
  composerRef
}: {
  personId: string
  composerRef: StructuredRoomTools['composerRef']
}) {
  const { directory } = useDirectory()
  const { run, pending } = useRoomAction()
  const [open, setOpen] = useState(false)
  const rooms = useBotGroups().filter((g) => {
    if (
      g.hostId !== 'local' ||
      g.remoteMembers?.length ||
      !g.members.some((m) => m.botId === personId)
    ) {
      return false
    }
    const project = projectOf(directory, g)
    return !project.archivedAt && !isReleased(project, g, personId)
  })
  if (!rooms.length) {
    return null
  }
  const insert = (room: BotGroup, taskId?: string) =>
    run(async (signal) => {
      const intent = composerRef.current?.draftText?.()
      await checkRoom(room, directory, signal)
      const result = await getKnowledgeContext({
        personId,
        projectId: room.id,
        taskId,
        intent,
        audience: 'person',
        signal
      })
      signal.throwIfAborted()
      if (!result.text) {
        toast.info('没取到可用内容。请在资料库确认允许取用的来源、书签或检索词。')
        return
      }
      const { group } = await checkRoom(room, directory, signal)
      if (
        taskId &&
        !group.threads?.some((t) => t.id === taskId && t.members.some((m) => m.botId === personId))
      ) {
        throw new Error('原话题已变化，未加入草稿。')
      }
      const composer = composerRef.current
      if (
        currentDirectory() !== directory ||
        composer?.draftText?.() !== intent ||
        !composer?.acceptsText() ||
        composer.isComposing?.()
      ) {
        throw new Error('会话或成员已变动，未加入草稿。')
      }
      composer.appendText(`\n${result.text}\n`)
      setOpen(false)
      toast.success('资料已加入单聊草稿，核对后再发送。')
    })
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setOpen(value)
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs">
          项目资料
        </Button>
      </PopoverTrigger>
      <PopoverContent data-yo-palette="chat" align="end">
        <div className="scrollbar-sleek grid max-h-80 gap-1 overflow-y-auto p-2 text-xs">
          <p>{pending ? '正在核对资料…' : '选择项目，把允许本人取用的资料加入单聊草稿。'}</p>
          {rooms.flatMap((room) =>
            [
              room.id,
              ...(room.threads ?? [])
                .filter((t) => t.members.some((m) => m.botId === personId))
                .map((t) => t.id)
            ].map((id) => (
              <Button
                key={id}
                className="min-w-0 justify-start"
                variant="ghost"
                size="xs"
                disabled={pending}
                onClick={() => void insert(room, id === room.id ? undefined : id)}
              >
                <span className="truncate">
                  {room.name}
                  {id !== room.id && ' / '}
                  {id !== room.id && botGroupRoomLabel(room, id)}
                </span>
              </Button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
