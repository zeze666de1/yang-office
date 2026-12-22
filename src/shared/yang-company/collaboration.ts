import type { BotGroup, BotGroupMessage, BotGroupTurn } from '../bots/bot-group'
import { botGroupSessionIds, botGroupTurnReplyText } from '../bots/bot-group'
import { assignRequest } from './dispatch'
import { emptyDirectory } from './directory'
import { botGroupRoomTimeline } from '../bots/bot-group-room-order'
import type { BotGroupTranscript } from '../bots/bot-group-transcript'
import type { Member, Project } from './directory'

export function collaborationDraft(
  group: BotGroup,
  members: readonly Member[],
  project: Project,
  peerId: string | null,
  directory = emptyDirectory()
): string {
  return assignRequest(group, members, project, peerId, directory).text
}

function fromMessage(message: BotGroupMessage) {
  return message.turns.map((turn) => ({
    id: turn.operationId,
    botId: turn.botId,
    name: turn.botName,
    requestId: message.rootRequestId ?? message.id,
    via: message.mentioned
      ? '群内点名'
      : message.answeredBy
        ? '协作回传'
        : message.requester?.told
          ? '进展通知'
          : message.requester
            ? '同事请求'
            : null,
    from:
      message.answeredBy?.name ??
      message.requester?.name ??
      (message.author.kind === 'bot' && message.author.id !== turn.botId
        ? message.author.name
        : null),
    answer: turn.revoked ? null : botGroupTurnReplyText(turn.reply, turn.answer),
    turn,
    workers: new Set(turn.workerDispatchIds).size
  }))
}

export function groupHistory(data: BotGroupTranscript, room: BotGroup, threadId?: string) {
  if (data.group.id !== room.id || data.group.hostId !== room.hostId) {
    return []
  }
  const messages = data.messages.filter((m) => m.groupId === room.id && m.threadId === threadId)
  const selected = threadId ? room.threads?.find((thread) => thread.id === threadId) : room
  if (!selected) {
    return []
  }
  const sessions = new Set(botGroupSessionIds([selected]))
  const currentSeats = new Map(selected.members.map((m) => [m.sessionId, m.botId]))
  const belongs = (turn: BotGroupTurn) =>
    sessions.has(turn.sessionId) &&
    (!currentSeats.has(turn.sessionId) || currentSeats.get(turn.sessionId) === turn.botId)
  const replies = data.replies?.filter(({ turn }) => belongs(turn))
  const sources = new Map(
    messages.flatMap((m) => m.turns.filter(belongs).map((turn) => [turn.operationId, m] as const))
  )
  const rows = botGroupRoomTimeline(messages, replies)
    .flatMap((line) => {
      const source = line.detached && line.turns[0] && sources.get(line.turns[0].operationId)
      return fromMessage(source ? { ...source, turns: line.turns } : line)
    })
    .filter((row) => belongs(row.turn))
  return [...new Map(rows.map((r) => [r.id, r])).values()].toReversed()
}
