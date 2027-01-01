import { useTranslate } from '@/i18n/use-translate'
import { openInOffice } from '../building/route'
import { RetainedFile } from '../GroupDeliveries'
import { useMemo } from 'react'
import { toast } from 'sonner'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { BotGroupRoomTools } from '@/components/bots/BotGroupChat'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { useNativeChatExplicitFileOpener } from '@/components/native-chat/links/actions/use-native-chat-file-link-click'
import { deliveryLinks, receiptLabel, requestLine } from './room-receipts'
import { deliveredBy, receiptWorkingFile } from './delivery-sources'
import { updateDesk, useOfficeInbox } from './inbox-store'

export function RoomStatus({
  status,
  question
}: {
  status: string
  question?: { id: string; name: string }
}) {
  return question ? (
    <button
      type="button"
      className="ga-button ga-press min-w-28 flex-1 truncate px-2 py-1 text-left text-(--yang-ink)"
      title={status}
      onClick={() => openInOffice({ answer: question.id })}
    >
      {question.name} 等你回话 · 打开答卡
    </button>
  ) : (
    <span role="status" className="min-w-28 flex-1 truncate text-muted-foreground" title={status}>
      {status}
    </span>
  )
}

export function Receipts({ tools, missed }: { tools: BotGroupRoomTools; missed?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="outline"
          aria-label={missed ? `${missed}有交接未启动，回执与取件` : '回执与取件'}
          title={missed ? `${missed}有交接未启动，查看回执` : '查看交办、留版和工作文件'}
        >
          {missed ? '交接未启动 · 回执' : '回执'}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        data-yo-portal="receipts"
        surface="yang-paper"
        className="flex w-96 max-w-[90vw] flex-col"
      >
        <div data-yo-heading="" className="flex shrink-0 items-center justify-between gap-2">
          <p className="text-sm font-medium">本次对话的交办记录</p>
          <Button variant="ghost" size="xs" onClick={tools.refresh} disabled={tools.loading}>
            刷新群
          </Button>
        </div>
        <div className="scrollbar-sleek min-h-0 overflow-y-auto">
          {missed && (
            <p role="status" className="py-2 text-sm text-destructive">
              重启时，{missed}有一条交接未启动。请先核对原群进展，避免重复交办。
            </p>
          )}
          <ReceiptList tools={tools} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function ReceiptList({ tools }: { tools: BotGroupRoomTools }) {
  const entries = useMemo(
    () =>
      tools.messages
        .flatMap((message) =>
          message.turns.map((turn) => ({
            turn,
            task: turn.revoked ? '' : requestLine(message, turn),
            sequence: message.sequence,
            room: message.threadId ?? message.groupId
          }))
        )
        .toReversed(),
    [tools.messages]
  )
  if (!entries.length) {
    return (
      <p className="pt-3 text-sm">{tools.loading ? '正在核对…' : '未见本机成员的执行回执。'}</p>
    )
  }
  return entries.map(({ turn, sequence, room, task }) => (
    <Receipt
      key={turn.operationId}
      turn={turn}
      tools={tools}
      sequence={sequence}
      room={room}
      task={task}
    />
  ))
}

function Receipt({
  turn,
  room,
  tools,
  sequence,
  task
}: {
  turn: BotGroupTurn
  room: string
  tools: BotGroupRoomTools
  sequence: number
  task: string
}) {
  const t = useTranslate()
  const links = useMemo(() => deliveryLinks(turn), [turn])
  const openFile = useNativeChatExplicitFileOpener(
    tools.files.get(turn.botId)?.fileLinkContext ?? null
  )
  const session = tools.sessions.get(turn.sessionId)
  const { deliveries } = useOfficeInbox()
  const versions = deliveries
    .filter((row) => row.room === room && deliveredBy(row, turn.botId, turn.operationId))
    .map((row) => ({ row, work: receiptWorkingFile(row, room, turn, openFile) }))
  const hasWorkingFile = versions.some(({ work }) => work)
  return (
    <div className="border-t py-2 text-sm first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">#{sequence}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{turn.botName}</span>
        <span>{receiptLabel(turn, session)}</span>
      </div>
      {task && <p className="mt-1 text-xs break-words text-muted-foreground">{task}</p>}
      {turn.error && !turn.revoked && <p className="break-words text-destructive">{turn.error}</p>}
      {!turn.revoked &&
        versions.map(({ row, work }) => (
          <RetainedFile
            key={row.id}
            row={row}
            rows={deliveries}
            locate={() =>
              void updateDesk({ action: 'reveal', id: row.id }).catch(() =>
                toast.error('未能定位这一版。')
              )
            }
          >
            {work && openFile && (
              <Button
                size="xs"
                variant="outline"
                title={work.path}
                aria-label={t(
                  'yangOffice.chat.openWorkingNamed',
                  'Open working draft · {{filename}}',
                  { filename: row.filename }
                )}
                onClick={() =>
                  openFile.open(work.href, { destination: openFile.destinationFor(work.href) })
                }
              >
                {t('yangOffice.chat.openWorking', 'Open working draft')}
              </Button>
            )}
          </RetainedFile>
        ))}
      {links.length > 0 && (
        <p className="mt-2 border-t pt-1 text-xs text-muted-foreground">
          {hasWorkingFile
            ? t(
                'yangOffice.chat.workingLocation',
                'The working draft may have changed. Links below still point to the original locations.'
              )
            : t(
                'yangOffice.chat.originalLocation',
                'The original opens from its working folder and may have changed.'
              )}
        </p>
      )}
      {links.map(({ href, path }) => {
        const resolved = openFile?.resolvePath(href)
        return (
          <Button
            key={href}
            title={resolved ?? path}
            variant="ghost-inset"
            size="xs"
            disabled={!resolved}
            className="mt-1 h-auto min-h-7 w-full justify-start text-left whitespace-normal"
            onClick={() => openFile?.open(href, { destination: openFile.destinationFor(href) })}
          >
            <FileText />
            <span className="min-w-0 break-all">
              {resolved
                ? `${hasWorkingFile ? '打开原帖链接' : '打开原件（当前稿）'} · ${resolved.split(/[\\/]/).at(-1)}`
                : `${path} · 无法定位工作区`}
            </span>
          </Button>
        )
      })}
    </div>
  )
}
