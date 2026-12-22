import { getIntlLocale } from '@/i18n/i18n'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { BotGroupRoomTools } from '@/components/bots/BotGroupChat'
import { readBotGroupDisplayTurn } from '../../../../shared/bots/bot-group'
import type { DeliveryRequest, DeliverySource } from '../../../../shared/yang-deliveries'
import { copyGroupKey, deliverySources, pendingCopies } from './chat/delivery-sources'
import { updateDesk, useOfficeInbox } from './chat/inbox-store'
import { DeliveryUse } from './DeliveryUse'
import { TextProof } from './TextProof'
import { ArtProof } from './art/ArtProof'

function filesInRoom(room: string, tools: BotGroupRoomTools) {
  const entries = new Map<string, DeliverySource>()
  for (const m of tools.messages) {
    if ((m.threadId ?? m.groupId) !== room) {
      continue
    }
    for (const saved of m.turns) {
      const { turn, journalItems } = readBotGroupDisplayTurn(
        saved,
        tools.sessions.get(saved.sessionId)?.groupTurnItems
      )
      const context = tools.files.get(turn.botId)?.fileLinkContext
      for (const source of deliverySources(room, turn, journalItems, context)) {
        entries.set(JSON.stringify([source.operation, source.original]), source)
      }
    }
  }
  return [...entries.values()]
}

export function GroupDeliveries({
  room,
  tools,
  agent
}: {
  room: string
  tools: BotGroupRoomTools
  agent?: string
}) {
  const { deliveries } = useOfficeInbox()
  const saved = deliveries.filter((row) => row.room === room)
  const files = useMemo(() => filesInRoom(room, tools), [room, tools])
  const missing = pendingCopies(files, saved)
  const [busy, setBusy] = useState(false)
  const request = async (...actions: DeliveryRequest[]) => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      for (const action of actions) {
        await updateDesk(action)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '未能核实留版。')
    }
    setBusy(false)
  }
  if (!saved.length && !missing.length) {
    return null
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs">
          本群交件 · {saved.length}
          {missing.length ? ` · 待收 ${missing.length}` : ''}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        data-yo-portal="deliveries"
        surface="yang-deliveries"
        className="max-h-[65vh] w-96 max-w-[90vw]"
      >
        <p className="text-xs text-muted-foreground">
          留版跟着话题走。点「收件」只取下方所列文件的当前版本。
        </p>
        {missing.map(([source, ...others]) => (
          <div key={copyGroupKey(source)} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 break-all">
              {[...new Set([source, ...others].map((item) => item.author))].join('、')} ·{' '}
              {source.original.startsWith('data:') ? '生成图' : source.original}
            </span>
            <Button
              size="xs"
              disabled={busy}
              aria-label={
                source.original.startsWith('data:') ? '收件 · 生成图' : `收件 · ${source.original}`
              }
              onClick={() =>
                void request(
                  ...[source, ...others].map((item): DeliveryRequest => ({
                    action: 'save',
                    source: item,
                    userSelected: true
                  }))
                )
              }
            >
              收件
            </Button>
          </div>
        ))}
        {saved.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-1 border-t pt-2 text-xs">
            <span className="min-w-0 basis-full break-all">
              {row.author} · {row.filename} ·{' '}
              {new Date(row.recorded).toLocaleString(getIntlLocale())}
              {row.relays?.length ? (
                <span className="block text-muted-foreground">
                  同版转交 · {[...new Set(row.relays.map((a) => a.author))].join('、')}
                </span>
              ) : null}
            </span>
            <ArtProof row={row} rows={saved} composerRef={tools.composerRef} agent={agent} />
            <TextProof row={row} />
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => void request({ action: 'reveal', id: row.id })}
            >
              定位留版
            </Button>
            <Button
              size="xs"
              disabled={busy}
              onClick={() => void request({ action: 'adopt', id: row.id, value: !row.adopted })}
            >
              {row.adopted ? '撤销采用' : '采用'}
            </Button>
            <DeliveryUse row={row} />
          </div>
        ))}
      </PopoverContent>
    </Popover>
  )
}
