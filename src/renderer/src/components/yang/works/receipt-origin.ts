import {
  botGroupRoom,
  type BotGroup,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import type { BotGroupRoomRow } from '../../../../../shared/bots/bot-group-room-order'
import { isReleased, projectOf, type Directory } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { SessionRow } from '../workshop/history'
import type { WorkOrder, WorkReceipt } from './model'

type TurnKey = Pick<BotGroupTurn, 'botId' | 'sessionId' | 'operationId'>
type PostKey = Pick<BotGroupMessage, 'groupId' | 'threadId' | 'id' | 'sequence'>
export type ReceiptTarget = PostKey & TurnKey

export function canReadReceipt(group: BotGroup, directory: Directory, key: ReceiptTarget) {
  if (
    group.hostId !== 'local' ||
    group.id !== key.groupId ||
    group.remoteMembers?.length ||
    (key.threadId && !group.threads?.some((thread) => thread.id === key.threadId))
  ) {
    return false
  }
  const project = projectOf(directory, group)
  return (
    !project.archivedAt &&
    !isReleased(project, group, key.botId) &&
    botGroupRoom(group, key.threadId).members.some(
      (seat) => seat.botId === key.botId && seat.sessionId === key.sessionId
    )
  )
}

function sameTurn(turn: BotGroupTurn, key: TurnKey) {
  return (
    !turn.revoked &&
    turn.operationId === key.operationId &&
    turn.sessionId === key.sessionId &&
    turn.botId === key.botId
  )
}

// Only rows already verified by readAssignment. The owner of a request is not
// necessarily the member who answered it.
export function receiptRow(
  order: Pick<WorkOrder, 'posted' | 'revision'>,
  receipt: WorkReceipt,
  evidence: readonly SessionRow[]
) {
  const { posted } = order
  const { sessionId, sequence } = receipt
  if (!posted || !sessionId || sequence === undefined || receipt.revision !== order.revision) {
    return undefined
  }
  const room = posted.threadId ?? posted.groupId
  const rows = evidence.filter((row) => row.turn.operationId === receipt.operationId)
  const row = rows[0]
  if (!row || rows.length !== 1) {
    return undefined
  }
  const { post, turn } = row
  return row.room === room &&
    post.id.length > 0 &&
    post.groupId === posted.groupId &&
    post.threadId === posted.threadId &&
    post.sequence === sequence &&
    sameTurn(turn, { ...receipt, sessionId })
    ? row
    : undefined
}

export function receiptTarget({ post, turn }: SessionRow): ReceiptTarget {
  const { id, groupId, threadId, sequence } = post
  const { botId, sessionId, operationId } = turn
  return { id, groupId, threadId, sequence, botId, sessionId, operationId }
}

// Distinguish a source older than this page from a conflicting or missing row on this page.
export function earlierReceipt(messages: readonly BotGroupRoomRow[], key: ReceiptTarget) {
  return (
    messages.some((m) => !m.detached) &&
    messages.every(
      (m) =>
        m.groupId === key.groupId &&
        m.threadId === key.threadId &&
        m.id !== key.id &&
        (m.detached || m.sequence > key.sequence) &&
        m.turns.every(
          (turn) => turn.operationId !== key.operationId || (m.detached && sameTurn(turn, key))
        )
    )
  )
}

// A detached reply is placed AFTER a different sequence by botGroupRoomTimeline.
// Both the source post and a single matching reply must be present.
export function receiptIndex(messages: readonly BotGroupRoomRow[], key: ReceiptTarget) {
  const inRoom = (m: BotGroupRoomRow) => m.groupId === key.groupId && m.threadId === key.threadId
  const source = messages.filter((m) => m.id === key.id && !m.detached)
  if (source.length !== 1 || !inRoom(source[0]) || source[0].sequence !== key.sequence) {
    return -1
  }
  const rows = messages.filter((m) => m.turns.some((t) => t.operationId === key.operationId))
  const row = rows[0]
  if (rows.length !== 1 || !inRoom(row)) {
    return -1
  }
  const turns = row.turns.filter((t) => t.operationId === key.operationId)
  if (turns.length !== 1 || !sameTurn(turns[0], key)) {
    return -1
  }
  if (row.detached ? row.id !== `reply:${key.operationId}` : row !== source[0]) {
    return -1
  }
  return messages.indexOf(row)
}

// A quoted file or a relay is not the production member's original delivery.
export function originalFiles(receipt: WorkReceipt, row: SessionRow, files: readonly Delivery[]) {
  return files.filter(
    (file) =>
      receipt.deliveryIds.includes(file.id) &&
      file.room === row.room &&
      file.person === row.turn.botId &&
      file.operation === row.turn.operationId &&
      files.filter((other) => other.id === file.id).length === 1
  )
}
