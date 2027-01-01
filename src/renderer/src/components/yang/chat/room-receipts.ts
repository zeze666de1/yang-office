import {
  botGroupCompletedText,
  botGroupReplyWithPreview,
  botGroupSidebarText,
  type BotGroup,
  botGroupSavedTurnNoReplyKind,
  botGroupTurnHasSavedEnd,
  readBotGroupDisplayTurn,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import { isQuietBotResult } from '../../../../../shared/bot-quiet-result'
import { isRootAgentJournalItem } from '../../../../../shared/agent-session/journal/agent-session-journal-producer'
import { botGroupPeerLine } from '../../../../../shared/bots/bot-group-peer-line'
import type { BotGroupSession } from '@/components/bots/BotGroupSessionReader'

export function recordedPost(
  messages: readonly BotGroupMessage[],
  groupId: string,
  threadId: string | undefined,
  messageId: string
) {
  return messages.find(
    (m) =>
      m.groupId === groupId &&
      m.threadId === threadId &&
      m.author.kind === 'owner' &&
      m.id === messageId
  )
}

type Session = Pick<BotGroupSession, 'readCurrent' | 'groupTurnItems' | 'isWorking'> & {
  prompts?: readonly unknown[]
  queuedMessages: Pick<BotGroupSession['queuedMessages'], 'holds'>
  submissions: readonly Pick<
    BotGroupSession['submissions'][number],
    | 'clientMessageId'
    | 'queuedMessageId'
    | 'dispatchState'
    | 'handoverRecorded'
    | 'handedOverAt'
    | 'notAnswered'
  >[]
}

const labels = {
  revoked: '已撤回',
  rejected: '投递失败',
  failed: '执行失败',
  continued: '后续消息已接入原回合',
  stopped: '已中止',
  answered: '已回复',
  received: '回信已并入原回合',
  ended: '已结束，未见回复',
  queued: '已排队',
  waiting: '等你答复',
  starting: '等待接手',
  running: '执行中',
  unknown: '回执待核'
}

function turnState(saved: BotGroupTurn, session?: Session): keyof typeof labels {
  const current = session?.readCurrent ? session : undefined
  const { turn, journalItems, openerKeepsTurn } = readBotGroupDisplayTurn(
    saved,
    current?.groupTurnItems
  )
  const submission = current?.submissions.find(
    (item) => item.clientMessageId === turn.operationId || item.queuedMessageId === turn.operationId
  )
  if (turn.revoked) {
    return 'revoked'
  }
  if (turn.error !== undefined || submission?.dispatchState === 'rejected') {
    return 'rejected'
  }
  if (turn.mailbox && openerKeepsTurn && !turn.reply && !turn.answer && !turn.outcome) {
    return 'received'
  }
  const lifecycle = journalItems.find(
    (item) => item.body.kind === 'turn' && isRootAgentJournalItem(item)
  )?.body
  const state = lifecycle?.kind === 'turn' ? lifecycle : undefined
  const outcome = turn.outcome ?? state?.outcome
  if (outcome === 'failure') {
    return 'failed'
  }
  const noReply = botGroupSavedTurnNoReplyKind(turn)
  if (noReply === 'continued') {
    return 'continued'
  }
  if (
    noReply === 'stopped' ||
    outcome === 'cancellation' ||
    outcome === 'interruption' ||
    state?.state === 'interrupted' ||
    submission?.notAnswered
  ) {
    return 'stopped'
  }
  if (turn.reply?.trim() || turn.answer?.trim()) {
    return 'answered'
  }
  // Older room records may lack the reply even though this operation's own
  // journal has its final answer. Never replace a saved empty or quiet verdict.
  if (turn.reply === undefined && !openerKeepsTurn && state?.state === 'completed') {
    const text = botGroupCompletedText(journalItems)
    if (text && !isQuietBotResult(text)) {
      return 'answered'
    }
  }
  if (state?.state === 'unverifiable') {
    return 'unknown'
  }
  if (botGroupTurnHasSavedEnd(turn) || state?.state === 'completed') {
    return 'ended'
  }
  // The session can be busy while this individual post is still waiting for handover.
  // Match BotGroupTurn's pending labels. Only its own live root lifecycle proves work.
  if (state?.state === 'running') {
    if (!saved.frozenItems && current?.prompts?.length) {
      return 'waiting'
    }
    return current?.isWorking && !saved.frozenItems ? 'running' : 'unknown'
  }
  if (current?.queuedMessages.holds(turn.operationId)) {
    return 'queued'
  }
  if (!current || !submission || submission.dispatchState === 'unknown') {
    return 'unknown'
  }
  return submission.handoverRecorded && submission.handedOverAt === undefined
    ? 'queued'
    : 'starting'
}

export function receiptLabel(saved: BotGroupTurn, session?: Session) {
  return labels[turnState(saved, session)]
}

// The host may have stopped after recording a colleague's send but before the room got
// a mail line. Report the seat only. A journal submission alone cannot name the root post.
export function missedHandoff(
  session:
    | (Pick<BotGroupSession, 'readCurrent' | 'submissions'> & Pick<Session, 'queuedMessages'>)
    | undefined,
  messages: readonly BotGroupMessage[],
  stoppedThrough = 0
) {
  const last = session?.readCurrent && session.submissions.at(-1)
  if (
    !last ||
    last.origin === 'client' ||
    last.source?.kind !== 'agent' ||
    last.dispatchState !== 'rejected' ||
    last.rejection?.kind !== 'hostRestarted' ||
    (last.keptAsQueuedMessageId && !session?.queuedMessages.holds(last.keptAsQueuedMessageId)) ||
    last.queuedMessageId
  ) {
    return false
  }
  const post = messages.findLast((m) => m.author.kind === 'owner')
  return (
    !!post &&
    post.sequence > stoppedThrough &&
    post.createdAt <= last.submittedAt &&
    !messages.some((m) => m.turns.some((t) => t.operationId === last.clientMessageId))
  )
}

export function requestLine(message: BotGroupMessage, turn: BotGroupTurn) {
  if (message.answeredBy || message.requester) {
    const peer = botGroupPeerLine(message)
    if (peer.kind === 'read') {
      return `${peer.reader}已收到${peer.peer}的回信`
    }
    if (peer.kind === 'asked' || peer.kind === 'told') {
      return peer.kind === 'asked' ? `${peer.from}请${peer.to}协助` : `${peer.from}通知${peer.to}`
    }
  }
  const line =
    message.text
      .split(/\r?\n/)
      .find((row) => row.trim() && !row.trimStart().startsWith('>'))
      ?.trim() ?? ''
  const prefix = `@${turn.botName} `
  return (line.startsWith(prefix) ? line.slice(prefix.length).trimStart() : line).slice(0, 100)
}

// Old listings have no operation ID. Require one unambiguous source on the current page.
export function roomPreviewSource(
  group: BotGroup,
  room: string,
  cursor: string,
  messages: readonly BotGroupMessage[]
) {
  const { latest } = group
  if (!cursor || !latest?.authorName) {
    return
  }
  let source: BotGroupTurn | undefined
  for (const post of messages) {
    if (post.groupId !== group.id || (post.threadId ?? post.groupId) !== room) {
      continue
    }
    for (const turn of post.turns) {
      if (
        turn.botName === latest.authorName &&
        turn.reply &&
        botGroupSidebarText(turn.reply) === latest.text
      ) {
        if (source || turn.operationId !== cursor) {
          return
        }
        source = turn
      }
    }
  }
  const seat = source
  if (
    !seat ||
    seat.replyPreview ||
    seat.revoked ||
    seat.error !== undefined ||
    seat.continuedBy ||
    (seat.outcome && seat.outcome !== 'success') ||
    !group.members.some((m) => m.botId === seat.botId && m.sessionId === seat.sessionId)
  ) {
    return
  }
  return seat
}

export function seatReplyPreview(
  seat: BotGroupTurn,
  at: number,
  read: Session['groupTurnItems'] | undefined
) {
  const display = readBotGroupDisplayTurn(seat, read)
  const result = !display.openerKeepsTurn && botGroupReplyWithPreview(display.journalItems)
  return result && result.completedAt === at && result.text === seat.reply
    ? result.preview
    : undefined
}

export function openedRoomPreview(
  group: BotGroup,
  room: string,
  cursor: string,
  messages: readonly BotGroupMessage[],
  sessions: ReadonlyMap<string, Pick<Session, 'readCurrent' | 'groupTurnItems'>>
) {
  const seat = roomPreviewSource(group, room, cursor, messages)
  const session = seat && sessions.get(seat.sessionId)
  return seat && group.latest && session?.readCurrent
    ? seatReplyPreview(seat, group.latest.at, session.groupTurnItems)
    : undefined
}

export function roomProgress(
  messages: readonly BotGroupMessage[],
  sessions: ReadonlyMap<string, Session>
) {
  const latest = messages.findLast((m) => m.author.kind === 'owner' && m.turns.length > 0)
  const root = latest?.rootRequestId ?? latest?.id
  const joined = new Set<string>()
  const running = new Map<string, { operation: string; task: string }>()
  const recent = new Map<string, BotGroupTurn>()
  for (const post of messages) {
    for (const saved of post.turns) {
      const session = sessions.get(saved.sessionId)
      const current = session?.readCurrent ? session : undefined
      const display = readBotGroupDisplayTurn(saved, current?.groupTurnItems)
      if (display.openerKeepsTurn && turnState(saved, current) === 'received') {
        continue
      }
      const next = display.turn.continuedBy
      if (next && !saved.revoked) {
        joined.add(next)
      }
      if (
        current?.isWorking &&
        !next &&
        !botGroupTurnHasSavedEnd(saved) &&
        turnState(saved, current) === 'running'
      ) {
        running.set(saved.sessionId, {
          operation: saved.operationId,
          task: requestLine(post, saved)
        })
      }
      if (root && (post.id === latest?.id || post.rootRequestId === root)) {
        recent.set(saved.sessionId, saved)
      }
    }
  }
  const summary = [...recent.values()]
    .map((turn) => {
      const state = turnState(turn, sessions.get(turn.sessionId))
      const received = joined.has(turn.operationId) && (state === 'running' || state === 'answered')
      const label = state === 'unknown' ? '暂未确认' : labels[state]
      return `${received ? '本轮收到 · ' : ''}${label} · ${turn.botName}`
    })
    .join('，')
  return { running, joined, summary }
}

export { deliveryLinks } from '../../../../../shared/yang-delivery-links'
