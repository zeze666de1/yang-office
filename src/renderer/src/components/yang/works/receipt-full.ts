import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { callBotRpc } from '@/lib/bot-hosts'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { quietBotResultText } from '../../../../../shared/bot-quiet-result'
import {
  botGroupCompletedReply,
  botGroupTurnReplyText,
  findBotGroupRoom
} from '../../../../../shared/bots/bot-group'
import { verifiedDirectory } from '../company/directory-store'
import type { SessionRow } from '../workshop/history'
import type { WorkOrder } from './model'
import { canReadReceipt, receiptRow, receiptTarget } from './receipt-origin'
import { worksForCompany } from './store'

export type ReceiptSource = { companyId: string; order: WorkOrder; row: SessionRow }

function current({ companyId, order, row }: ReceiptSource) {
  const live = worksForCompany(companyId).find((entry) => entry.id === order.id)
  const key = receiptTarget(row)
  const receipt = live?.receipts.find((r) => r.operationId === key.operationId)
  if (
    !live?.posted ||
    live.revision !== order.revision ||
    live.posted.postId !== order.posted?.postId ||
    live.posted.operationId !== order.posted?.operationId ||
    !receipt ||
    !receiptRow(live, receipt, [row])
  ) {
    return false
  }
  const directory = verifiedDirectory()
  const room = findBotGroupRoom(readBotGroupsOnHost('local') ?? [], row.room)
  return (
    directory &&
    room &&
    room.threadId === key.threadId &&
    canReadReceipt(room.group, directory, key)
  )
}

// The 16k history cut can leave one fewer code unit at a surrogate pair.
const historyEdge = 16_000 - 1

// Page replies may end in an ellipsis. Detached history can also retain only the tail.
export function needsOriginal(text: string, source?: ReceiptSource) {
  const turn = source?.row.turn
  const reply = turn?.reply ?? text
  return (
    reply.endsWith('…') || reply.length >= historyEdge || (turn?.answer?.length ?? 0) >= historyEdge
  )
}

// Reader only. Never pass the expanded text back to the work decision or delivery collector.
export async function readOriginal(source: ReceiptSource, signal: AbortSignal) {
  const { post, turn } = source.row
  if (
    signal.aborted ||
    !current(source) ||
    !turn.reply ||
    (turn.answer?.length ?? 0) >= historyEdge
  ) {
    return
  }
  const { items } = await callBotRpc<{ items: AgentJournalRenderItem[] }>(
    { hostId: 'local' },
    'bots.groups.turnRows',
    { groupId: post.groupId, threadId: post.threadId, operationId: turn.operationId },
    { signal, abortableLocal: true }
  )
  if (
    signal.aborted ||
    !current(source) ||
    items.some((i) => i.shortened && i.body.kind === 'message')
  ) {
    return
  }
  const reply = botGroupCompletedReply(items)
  if (!reply) {
    return
  }
  const preview = turn.reply
  const visible = quietBotResultText(reply.text)
  const matches =
    preview.endsWith('…') &&
    preview.length > 1 &&
    visible.length >= preview.length &&
    visible.startsWith(preview.slice(0, -1))
  if (visible !== preview && !matches) {
    return
  }
  return botGroupTurnReplyText(quietBotResultText(reply.full), turn.answer)
}
