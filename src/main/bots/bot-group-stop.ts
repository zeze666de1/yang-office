import type { z } from 'zod'
import {
  botGroupRemoteKey,
  botGroupRoom,
  botGroupTurnHasSavedEnd,
  type BotGroupStop
} from '../../shared/bots/bot-group'
import { structuredAgentSessionPayloadFingerprint } from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { readAgentSessionFailureFact } from '../../shared/agent-session/failures/agent-session-failure'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { requireStructuredHost } from './bot-chat-session'
import type { BotGroupRuntime } from './bot-group-runtime'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import { groupOperationTurn, stoppedGroupQueuedMessage } from './bot-group-stopped-turn'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'

/** The cutoff and the cancels are one room operation, so a send at the new revision cannot start
 *  a turn that a late cancel then stops. */
export function stopBotGroup(
  groups: BotGroupRuntime,
  groupId: string,
  botId?: string,
  threadId?: string,
  expectedMember?: z.infer<typeof BotGroupStop>['expectedMember']
) {
  return runKeyedSerializedOperation(groups.queues, groupId, async () => {
    const group = groups.store.get(groupId)
    const previous = botGroupRoom(group, threadId)
    const sequence = groups.store.roomMessages(groupId, threadId, 1)[0]?.sequence ?? 0
    // Recheck inside the room queue, before writing the cutoff or cancelling any session.
    if (expectedMember) {
      const owners = previous.members.filter(
        (m) => m.botId === botId || m.sessionId === expectedMember.sessionId
      )
      if (
        !botId ||
        owners.length !== 1 ||
        owners[0].botId !== botId ||
        owners[0].sessionId !== expectedMember.sessionId ||
        sequence !== expectedMember.throughSequence
      ) {
        throw new BotFailureError('groupChanged')
      }
    }
    const stopping = (member: { botId: string }) => !botId || member.botId === botId
    const members = previous.members.map((member) =>
      stopping(member) ? { ...member, stoppedThroughSequence: sequence } : member
    )
    // Remote members can't be stopped from here: their unanswered asks only say so.
    for (const message of groups.store.roomMessages(groupId, threadId, 40)) {
      const stops = (ask: NonNullable<typeof message.remoteAsks>[number]) =>
        !ask.reply && !ask.stopped && stopping({ botId: botGroupRemoteKey(ask) })
      if (message.remoteAsks?.some(stops)) {
        groups.store.update({
          ...message,
          remoteAsks: message.remoteAsks.map((ask) =>
            stops(ask) ? { ...ask, stopped: true as const } : ask
          )
        })
      }
    }
    groups.store.put({
      ...group,
      revision: group.revision + 1,
      ...(threadId
        ? {
            threads: group.threads?.map((thread) =>
              thread.id === threadId ? { ...thread, members } : thread
            )
          }
        : { members })
    })
    groups.changed(group.id)
    const host = await requireStructuredHost(groups.runtime)
    const stopped = previous.members.filter(stopping)
    const cancelled = await Promise.all(
      stopped.map(({ sessionId }) =>
        host.cancel(
          { callerKey: `bot-group-stop:${groupId}` },
          {
            envelope: {
              sessionId,
              clientOperationId: mintAgentSessionOperationId(Date.now()),
              expectedRuntimeFence:
                host.deps.store.requireWritableRecord(sessionId).lease.runtimeFence,
              payloadFingerprint: structuredAgentSessionPayloadFingerprint({
                method: 'agentSession.cancel',
                sessionId,
                fields: {}
              })
            }
          }
        )
      )
    )
    await returnStoppedQueuedCards(
      groups,
      host,
      stopped.map(({ sessionId }) => sessionId),
      group.id,
      threadId
    )
    return cancelled
  })
}

/** A queued card of a stopped turn returns as stopped, and its room turn reads not started: both at the Stop. */
async function returnStoppedQueuedCards(
  groups: BotGroupRuntime,
  host: StructuredAgentSessionHost,
  sessionIds: readonly string[],
  groupId: string,
  threadId?: string
): Promise<void> {
  let returned = false
  for (const sessionId of sessionIds) {
    const { journal } = await host.conversation(sessionId)
    const stopped = (await journal.queuedMessages.list()).flatMap((card) => {
      const message =
        card.state === 'waiting'
          ? stoppedGroupQueuedMessage(groups, sessionId, card.messageId)
          : undefined
      return message?.groupId === groupId && message.threadId === threadId ? [card.messageId] : []
    })
    if (stopped.length === 0) {
      continue
    }
    await journal.queuedMessages.returnStopped(stopped)
    // Only still-waiting cards are returned. Never infer a cancellation from the pre-Stop list.
    for (const operationId of stopped) {
      const card = await journal.queuedMessages.get(operationId)
      const rejection = readAgentSessionFailureFact(card?.returnedRejection)
      if (
        card?.state !== 'returned' ||
        rejection?.kind !== 'cancelled' ||
        !rejection.neverReachedAgent
      ) {
        continue
      }
      const current = groupOperationTurn(groups, sessionId, operationId)
      if (!current) {
        continue
      }
      const { message, turn } = current
      if (
        message.groupId !== groupId ||
        message.threadId !== threadId ||
        turn.revoked ||
        turn.error !== undefined ||
        turn.failure ||
        turn.answer !== undefined ||
        turn.continuedBy ||
        botGroupTurnHasSavedEnd(turn)
      ) {
        continue
      }
      // This settles the room request only. No agent turn ran or accrued time.
      groups.store.update({
        ...message,
        turns: message.turns.map((item) =>
          item === turn ? { ...item, reply: null, outcome: 'cancellation' } : item
        )
      })
    }
    returned = true
  }
  if (returned) {
    groups.changed(groupId)
  }
}
