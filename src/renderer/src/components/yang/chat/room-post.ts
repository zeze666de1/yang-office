import { groupPost } from '@/components/bots/bot-group-room-tools'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { callBotRpc } from '@/lib/bot-hosts'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'
import { BoundedMap } from '../../../../../shared/collections/bounded-map'
import { nameBasedUuid } from '../../../../../shared/workspace-layout/persistence/workspace-layout-minted-ids'
import type { OfficeRequest } from './inbox-store'
import { recordedPost } from './room-receipts'

export async function recoverRoomPost(
  group: BotGroup,
  threadId: string | undefined,
  messageId: string
) {
  const page = await callBotGroupRpc<BotGroupTranscript>(group, 'bots.groups.read', {
    groupId: group.id,
    threadId
  })
  return recordedPost(page.messages, group.id, threadId, messageId)
}

type RoomQuestion = OfficeRequest & { occurrenceIds: readonly string[] }

// The host serializes posts per group and looks up messageId. Both windows mint the same id even
// when their form revisions or choices differ. Each occurrence includes epoch, row and slot.
export function roomAnswerMessageId(group: BotGroup, request: RoomQuestion) {
  const { threadId, botId, sessionId, occurrenceIds } = request
  return nameBasedUuid(
    JSON.stringify([
      'office-room-answer',
      group.hostId,
      group.id,
      threadId,
      botId,
      sessionId,
      [...occurrenceIds].sort()
    ])
  )
}

// This cache only avoids a resend after a lost acknowledgement. Identity survives its eviction.
const attempted = new BoundedMap<string, true>({ maxEntries: 256 })

export async function postRoomAnswer(
  group: BotGroup,
  request: RoomQuestion,
  body: string,
  isCurrent?: () => boolean
) {
  if (request.groupId !== group.id || !request.occurrenceIds.length) {
    return null
  }
  const { threadId, botId, sessionId } = request
  const messageId = roomAnswerMessageId(group, request)
  const previous = attempted.has(messageId)
  attempted.set(messageId, true)
  const post = groupPost(group, threadId, messageId, body.trim(), [], 'steer')
  const recover = () => recoverRoomPost(group, threadId, messageId)
  let receipt = previous ? await recover() : undefined
  if (!receipt) {
    // Either the roster lookup or the retry read can outlive this exact question.
    if (isCurrent && !isCurrent()) {
      return null
    }
    const sent = await callBotRpc<{ message: BotGroupMessage }>(
      group,
      'bots.groups.send',
      post
    ).catch(() => null)
    receipt = sent ? recordedPost([sent.message], group.id, threadId, messageId) : await recover()
  }
  if (!receipt || receipt.text !== post.text) {
    return null
  }
  const turn = receipt.turns.find((t) => t.botId === botId && t.sessionId === sessionId)
  return turn &&
    !turn.error &&
    !turn.failure &&
    !turn.revoked &&
    (!turn.outcome || turn.outcome === 'success')
    ? receipt
    : null
}
