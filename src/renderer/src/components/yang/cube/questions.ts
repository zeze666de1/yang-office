import {
  nativeChatReplyExcerpt,
  nativeChatReplyQuoteOf
} from '@/components/native-chat/composer/reply/native-chat-reply-quote'
import {
  botGroupTurnHasSavedEnd,
  botGroupTurnReplyText,
  type BotGroup,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import { createMarkdownFenceTracker } from '../../../../../shared/markdown/markdown-fence-scanner'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'

type Marked = { question: string; options: string[]; block: string }
export type FollowUp = Marked & {
  id: string
  room: string
  group: string
  thread?: string
  botId: string
  name: string
  sessionId: string
  operationId: string
  sequence: number
  messageId: string
  reply: string
  at: number
}

// Old office cards.mjs used line markers. Keep them and the original spelling,
// but never infer a card from punctuation, quoted examples, or peer mail.
export function markedQuestions(text: string): Marked[] {
  const entries: Marked[] = []
  const fence = createMarkdownFenceTracker()
  let current: Marked | undefined
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      continue
    }
    if (fence.consume(raw) || fence.insideFence) {
      current = undefined
      continue
    }
    const match = /^(?: {0,3})【(问你|选项)】\s*[：:]?\s*(.*)$/u.exec(raw)
    const words = match?.[2]?.trim()
    if (!words || !match || words === '问题文本') {
      current = undefined
      continue
    }
    if (match[1] === '问你') {
      if (entries.length === 5) {
        break
      }
      current = { question: words, options: [], block: line }
      entries.push(current)
    } else if (current && current.options.length < 5 && words.length <= 180) {
      current.options.push(words)
      current.block += `\n${line}`
    } else {
      current = undefined
    }
  }
  return entries
}

function owner(post: BotGroupMessage) {
  return (
    post.author.kind === 'owner' &&
    !post.automationRun &&
    !post.requester &&
    !post.answeredBy &&
    !post.triggeredBy &&
    !post.fromItems &&
    !post.fromReports &&
    !post.mentioned
  )
}
function intact(turn: BotGroupTurn) {
  return (
    !turn.revoked &&
    turn.error === undefined &&
    !turn.failure &&
    (!turn.outcome || turn.outcome === 'success')
  )
}

function toOwner(post: BotGroupMessage, turn: BotGroupTurn, byId: Map<string, BotGroupMessage>) {
  if (owner(post)) {
    return !turn.mailbox
  }
  if (
    post.author.kind !== 'bot' ||
    post.author.id !== turn.botId ||
    Boolean(post.answeredBy) === Boolean(post.requester) ||
    post.mentioned ||
    !post.rootRequestId
  ) {
    return false
  }
  // A delegate can post a public question alongside a private progress report.
  // Only the public reply is scanned, in the original room and the delegate's own seat.
  const root = byId.get(post.rootRequestId)
  return (
    !!root &&
    owner(root) &&
    root.sequence < post.sequence &&
    (post.rootSequence == null || post.rootSequence === root.sequence) &&
    root.turns.some(
      (t) =>
        intact(t) &&
        !t.continuedBy &&
        (post.requester ? !!turn.mailbox : t.botId === turn.botId && t.sessionId === turn.sessionId)
    )
  )
}

function answered(q: FollowUp, post: BotGroupMessage) {
  if (!owner(post) || post.sequence <= q.sequence) {
    return false
  }
  const receipt = post.turns.find(
    (t) => t.botId === q.botId && t.sessionId === q.sessionId && intact(t)
  )
  if (!receipt) {
    return false
  }
  const quote = nativeChatReplyQuoteOf(post.text)
  if (quote) {
    return (
      quote.author === 'agent' &&
      (quote.label === q.name || quote.label === receipt.botName) &&
      !!quote.rest.trim() &&
      (quote.excerpt === nativeChatReplyExcerpt(q.block) ||
        quote.excerpt === nativeChatReplyExcerpt(q.reply))
    )
  }
  // A hand-written option is also an answer, but another assignment to the same
  // person is not enough to infer an answer.
  const text = post.text.split('\n\n以下为原库引用，')[0].trim()
  const target = `@${receipt.botName} `
  if (!text.startsWith(target)) {
    return q.options.includes(text)
  }
  const words = text.slice(target.length).trim()
  // formatAskAnswer quotes the short prompt, while a delegate may prefix it
  // with the occasion in the room. Require the full question and an actual choice.
  const card = /^> (.+)\r?\n\r?\n(.+)$/u.exec(words)
  if (!card) {
    return q.options.includes(words)
  }
  const [, prompt, choice] = card
  const question = q.question.slice(q.question.search(/[，,：:]/u) + 1).trimStart()
  return q.options.includes(choice) && (prompt === q.question || prompt === question)
}

export type QuestionCursor = {
  through: number
  unfinished: string[]
  admitted: string[]
  delegates?: true
}
export function questionCursor(raw: string | null): QuestionCursor | undefined {
  if (!raw) {
    return undefined
  }
  try {
    const cursor = JSON.parse(raw)
    if (
      Number.isSafeInteger(cursor?.through) &&
      cursor.through >= 0 &&
      [cursor.unfinished, cursor.admitted].every(
        (a) => Array.isArray(a) && a.every((v) => typeof v === 'string')
      )
    ) {
      return cursor
    }
  } catch {
    // A missing or unreadable baseline never imports historical questions.
  }
  return undefined
}

export function scanQuestions(
  group: BotGroup,
  thread: string | undefined,
  messages: readonly BotGroupMessage[],
  previous: QuestionCursor | undefined,
  start: number
) {
  const room = thread ?? group.id
  const branch = thread ? group.threads?.find((t) => t.id === thread) : group
  const records = messages
    .filter((m) => m.groupId === group.id && m.threadId === thread)
    .sort((a, b) => a.sequence - b.sequence)
  const byId = new Map(records.map((m) => [m.id, m]))
  // Older readers skipped delegated posts, including questions on the current assignment.
  const resume = previous && !previous.delegates ? records.findLast(owner)?.id : undefined
  const cursor: QuestionCursor = {
    through: previous?.through ?? 0,
    unfinished: [],
    admitted: [],
    delegates: true
  }
  const open: FollowUp[] = []
  for (const post of records) {
    cursor.through = Math.max(cursor.through, post.sequence)
    for (const turn of post.turns) {
      if (
        group.hostId !== 'local' ||
        !turn.operationId ||
        !turn.sessionId ||
        !intact(turn) ||
        (!!turn.answer && turn.answer === turn.reply) ||
        turn.continuedBy !== undefined ||
        !branch?.members.some((m) => m.botId === turn.botId && m.sessionId === turn.sessionId) ||
        !toOwner(post, turn, byId)
      ) {
        continue
      }
      const base = JSON.stringify([post.id, turn.operationId, turn.sessionId, turn.botId])
      if (!botGroupTurnHasSavedEnd(turn)) {
        cursor.unfinished.push(base)
        continue
      }
      // answer belongs to a colleague. Only the public, finished reply can ask the owner.
      const reply = botGroupTurnReplyText(turn.reply, undefined)
      if (!reply?.includes('【问你】')) {
        continue
      }
      const fresh = previous
        ? post.sequence > previous.through ||
          previous.unfinished.includes(base) ||
          (resume !== undefined &&
            ((!!post.requester && post.rootRequestId === resume) ||
              (!!turn.answer && post.id === resume)))
        : post.createdAt >= start
      for (const marked of markedQuestions(reply)) {
        const id = `group-question:${JSON.stringify([group.id, room, base, englishTextHash(marked.block)])}`
        if ((!fresh && !previous?.admitted.includes(id)) || cursor.admitted.includes(id)) {
          continue
        }
        cursor.admitted.push(id)
        const item: FollowUp = {
          ...marked,
          id,
          group: group.id,
          thread,
          room,
          botId: turn.botId,
          name: turn.botName,
          sequence: post.sequence,
          sessionId: turn.sessionId,
          operationId: turn.operationId,
          messageId: post.id,
          reply,
          at: post.createdAt + (turn.durationMs ?? 0)
        }
        open.push(item)
      }
    }
  }
  // One answer can close one unambiguous question. Two unrelated questions
  // may offer the same short option. Never resolve both from a single “yes”.
  if (open.length) {
    for (const record of records) {
      const matches = open.filter((q) => answered(q, record))
      if (matches.length === 1) {
        open.splice(open.indexOf(matches[0]), 1)
      }
    }
  }
  return { cursor, open: open.sort((a, b) => b.at - a.at) }
}
