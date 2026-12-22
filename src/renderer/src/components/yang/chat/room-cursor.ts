import {
  botGroupTurnHasSavedEnd,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import type { BotGroupTranscript } from '../../../../../shared/bots/bot-group-transcript'

export type RoomCursor = {
  through: number
  unfinished: Record<string, number>
  tracksReplies?: true
}
export function parseCursor(raw: string | null): RoomCursor | null {
  if (!raw) {
    return null
  }
  try {
    const saved = JSON.parse(raw)
    if (
      Number.isSafeInteger(saved.through) &&
      saved.through >= 0 &&
      saved.unfinished &&
      typeof saved.unfinished === 'object' &&
      !Array.isArray(saved.unfinished) &&
      Object.values(saved.unfinished).every(
        (v) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= saved.through
      )
    ) {
      return saved
    }
  } catch {
    return null
  }
  return null
}

export async function catchUpRoom(args: {
  groupId: string
  threadId?: string
  start: number
  cursor: RoomCursor | null
  read: (before?: number) => Promise<BotGroupTranscript>
  collect: (turn: BotGroupTurn) => Promise<void>
}) {
  const { cursor, groupId, threadId } = args
  const through = cursor?.through ?? 0
  const oldest = cursor ? Math.min(through + 1, ...Object.values(cursor.unfinished)) : null
  const records = new Map<string, BotGroupMessage>()
  let before: number | undefined
  let newest = through
  for (;;) {
    const page = await args.read(before)
    if (page.group.id !== groupId || page.group.hostId !== 'local') {
      throw new Error('群来源不符')
    }
    for (const m of page.messages) {
      if (m.groupId !== groupId || m.threadId !== threadId) {
        throw new Error('群话题不符')
      }
      newest = Math.max(newest, m.sequence)
      records.set(m.id, m)
    }
    const first = page.messages[0]
    if (
      !page.hasEarlier ||
      !first ||
      (oldest === null ? first.createdAt < args.start : first.sequence <= oldest)
    ) {
      break
    }
    if (before !== undefined && first.sequence >= before) {
      throw new Error('群记录分页未前进')
    }
    before = first.sequence
  }
  const unfinished = new Map<string, number>()
  let failed = 0
  let blocked = 0
  let completed = 0
  const ordered = [...records.values()].sort((a, b) => a.sequence - b.sequence)
  // Older clients considered a progress note to a colleague final. Recheck only
  // the current assignment when it also has a separate reply to the owner.
  const resume =
    cursor && !cursor.tracksReplies ? ordered.findLast((m) => m.author.kind === 'owner') : undefined
  for (const m of ordered) {
    for (const turn of m.turns) {
      if (turn.revoked) {
        continue
      }
      const fresh = cursor
        ? m.sequence > through ||
          Object.hasOwn(cursor.unfinished, turn.operationId) ||
          (m === resume && !!turn.answer && !!turn.reply)
        : m.createdAt >= args.start
      if (turn.error !== undefined || turn.outcome === 'failure') {
        if (fresh) {
          blocked++
        }
        if (!turn.reply && !turn.answer) {
          continue
        }
      }
      if (!botGroupTurnHasSavedEnd(turn) && turn.error === undefined) {
        unfinished.set(turn.operationId, m.sequence)
        continue
      }
      if (!fresh || turn.continuedBy !== undefined) {
        continue
      }
      try {
        await args.collect(turn)
        completed++
      } catch {
        unfinished.set(turn.operationId, m.sequence)
        failed++
      }
    }
  }
  return {
    cursor: {
      through: newest,
      unfinished: Object.fromEntries(unfinished),
      tracksReplies: true as const
    },
    failed,
    blocked,
    completed
  }
}
