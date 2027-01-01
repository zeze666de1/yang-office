import { useEffect } from 'react'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { previewLine } from './preview-line'
import type { BotGroupRoomTools } from '@/components/bots/bot-group-room-tools'
import { openedRoomPreview, roomPreviewSource, requestLine } from './room-receipts'
import {
  questionCursor,
  scanQuestions,
  type QuestionCursor,
  type FollowUp
} from '../cube/questions'
import {
  botGroupTurnReplyText,
  type BotGroup,
  type BotGroupMessage
} from '../../../../../shared/bots/bot-group'
import {
  registry,
  publish,
  samePreviewSource,
  useRoomSignals,
  type RoomSignal
} from './room-signal-store'
export { useRoomSignals, useRoomSeatPreview, type RoomSignal } from './room-signal-store'
const seenKey = (id: string) => `yang.office.seen.v1:${id}`
const start = Date.now()
const questionKey = (group: string, room: string) =>
  `yang.office.questions.v1:${JSON.stringify([group, room])}`
function readQuestions(group: string, room: string) {
  try {
    return questionCursor(localStorage.getItem(questionKey(group, room)))
  } catch {
    return undefined
  }
}
function saveQuestions(group: string, room: string, cursor: QuestionCursor) {
  try {
    localStorage.setItem(questionKey(group, room), JSON.stringify(cursor))
  } catch {
    // The room's in-memory baseline still works. Never persist message text.
  }
}
function currentQuestion(q: FollowUp) {
  return registry.get(q.room)?.item.questions?.find((item) => item.id === q.id)
}
export function isCurrentRoomQuestion(
  q: FollowUp,
  group: BotGroup,
  messages: readonly BotGroupMessage[]
) {
  const entry = registry.get(q.room)
  if (!entry || entry.item.group !== group.id || currentQuestion(q)?.block !== q.block) {
    return false
  }
  const fresh = scanQuestions(group, q.thread, messages, entry.follow, start)
  return fresh.open.some(
    (item) => item.id === q.id && item.block === q.block && item.reply === q.reply
  )
}
export function dismissQuestion(q: FollowUp) {
  const entry = registry.get(q.room)
  if (!entry || !currentQuestion(q)) {
    return
  }
  entry.follow = { ...entry.follow, admitted: entry.follow.admitted.filter((id) => id !== q.id) }
  const questions = entry.item.questions?.filter((item) => item.id !== q.id)
  entry.item = {
    ...entry.item,
    questions,
    latestQuestion: questions?.some((item) => item.operationId === entry.cursor)
  }
  saveQuestions(q.group, q.room, entry.follow)
  if (entry.cursor === q.operationId && entry.item.unread) {
    markRoomSeen(q.room)
  } else {
    publish()
  }
}
const active = new Map<string, Map<string, string>>()
function showOpenedPreview(room: string, opened?: RoomSignal['opened']) {
  const entry = registry.get(room)
  const prior = entry?.item.opened
  if (entry && (prior?.text !== opened?.text || prior?.saved !== opened?.saved)) {
    entry.item = { ...entry.item, opened }
    publish()
  }
}

export function useOpenedRoomSignal(group: BotGroup, room: string, tools: BotGroupRoomTools) {
  const notice = useRoomSignals().find((row) => row.room === room)
  const { messages, sessions, loading } = tools
  useEffect(() => {
    const row = registry.get(room)
    const latest = group.latest
    if (!row || row.item !== notice || notice?.group !== group.id) {
      return
    }
    const text = !loading && openedRoomPreview(group, room, row.cursor, messages, sessions)
    showOpenedPreview(room, latest && text ? { saved: latest.text, text } : undefined)
  }, [notice, group, room, messages, sessions, loading])
  useEffect(() => () => showOpenedPreview(room), [room])
  return notice
}

export function roomLatestLine(group: BotGroup, signals: readonly RoomSignal[]) {
  const latest = group.latest
  if (!latest) {
    return ''
  }
  const rooms = signals.filter((s) => s.group === group.id)
  const matching = rooms.filter((s) => s.at === latest.at && s.by === latest.authorName)
  const row =
    matching.length === 1 && rooms.length === 1 + (group.threads?.length ?? 0)
      ? matching[0]
      : undefined
  const watched = row?.watched
  const members =
    row?.room === group.id ? group.members : group.threads?.find((t) => t.id === row?.room)?.members
  const preview =
    row?.opened ??
    (watched && members?.some((m) => m.botId === watched.botId && m.sessionId === watched.sessionId)
      ? watched
      : undefined)
  return previewLine(preview?.saved === latest.text ? preview.text : latest.text)
}

// A restored turn can have neither a reply nor an end marker. Only live session
// facts may light up a room. SeatWatch already reads those for approval cards.
function occupants(room: string) {
  const workers = active.get(room)
  return {
    working: workers ? Array.from(workers.values()) : [],
    workerIds: workers ? Array.from(workers.keys()) : []
  }
}

export function reportRoomWorker(room: string, id: string, name: string) {
  const crew = active.get(room) ?? new Map<string, string>()
  const refresh = () => {
    const row = registry.get(room)
    if (row) {
      row.item = { ...row.item, ...occupants(room) }
      publish()
    }
  }
  crew.set(id, name)
  active.set(room, crew)
  refresh()
  return () => {
    crew.delete(id)
    if (crew.size === 0) {
      active.delete(room)
    }
    refresh()
  }
}

export function markRoomSeen(room: string) {
  const entry = registry.get(room)
  if (!entry?.item.unread) {
    return
  }
  entry.item = { ...entry.item, unread: false }
  try {
    localStorage.setItem(seenKey(room), entry.cursor)
  } catch {
    // The live signal still works until the window closes.
  }
  publish()
}

export function forgetRoom(room: string) {
  if (registry.delete(room)) {
    publish()
  }
}

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 240)

export function summarizeRoom(
  group: BotGroup,
  thread: string | undefined,
  messages: readonly BotGroupMessage[]
) {
  const room = thread ?? group.id
  const branch = group.threads?.find((t) => t.id === thread)
  const title = thread ? `${group.name} · ${botGroupRoomLabel(group, thread)}` : group.name
  let at = branch?.createdAt ?? group.createdAt
  let by = ''
  let text = ''
  let cursor = ''
  let incoming = false
  for (const m of messages) {
    if (m.groupId !== group.id || m.threadId !== thread) {
      continue
    }
    if (m.createdAt >= at && (m.author.kind === 'owner' || m.text.trim())) {
      at = m.createdAt
      by = m.automationRun ? '例行工作' : m.author.kind === 'owner' ? '我' : m.author.name
      text =
        (m.requester || m.answeredBy) && m.turns[0] ? requestLine(m, m.turns[0]) : oneLine(m.text)
      cursor = m.id
      incoming = m.author.kind !== 'owner'
    }
    for (const t of m.turns) {
      if (t.revoked || t.continuedBy || t.error !== undefined) {
        continue
      }
      const reply = botGroupTurnReplyText(t.reply && (t.replyPreview ?? t.reply), t.answer)
      if (!reply) {
        continue
      }
      const brief = oneLine(reply)
      const stamp =
        group.latest?.authorName === t.botName && oneLine(group.latest.text) === brief
          ? group.latest.at
          : m.createdAt + (t.durationMs ?? 0)
      if (stamp >= at) {
        text = brief
        by = t.botName
        at = stamp
        cursor = t.operationId
        incoming = true
      }
    }
  }
  return {
    item: {
      room,
      group: group.id,
      title,
      at,
      by,
      text: previewLine(text),
      ...occupants(room)
    },
    incoming,
    cursor
  }
}

export function signalRoom(
  group: BotGroup,
  thread: string | undefined,
  messages: readonly BotGroupMessage[]
) {
  const { item, cursor, incoming } = summarizeRoom(group, thread, messages)
  const old = registry.get(item.room)
  const latest = group.latest
  const members = thread ? group.threads?.find((t) => t.id === thread)?.members : group.members
  const turn =
    latest && item.at === latest.at && members
      ? roomPreviewSource({ ...group, members }, item.room, cursor, messages)
      : undefined
  const source = turn && latest ? { turn, at: latest.at, saved: latest.text } : undefined
  const previous = old?.item.group === group.id ? old.follow : readQuestions(group.id, item.room)
  const { cursor: follow, open: questions } = scanQuestions(
    group,
    thread,
    messages,
    previous,
    start
  )
  if (JSON.stringify(previous) !== JSON.stringify(follow)) {
    saveQuestions(group.id, item.room, follow)
  }
  const latestQuestion = questions.some((q) => q.operationId === cursor)
  let unread = false
  if (incoming) {
    if (old) {
      unread = old.cursor !== cursor || old.item.unread
    } else {
      try {
        const prior = localStorage.getItem(seenKey(item.room))
        unread = prior !== null && prior !== cursor
        if (!prior) {
          localStorage.setItem(seenKey(item.room), cursor)
        }
      } catch {
        // Baseline on first visit without serializing message content.
      }
    }
  }
  if (
    old &&
    old.cursor === cursor &&
    samePreviewSource(old.source, source) &&
    JSON.stringify(old.follow) === JSON.stringify(follow) &&
    JSON.stringify(old.item.questions) === JSON.stringify(questions) &&
    old.item.by === item.by &&
    old.item.text === item.text &&
    old.item.title === item.title &&
    old.item.at === item.at &&
    old.item.unread === unread &&
    JSON.stringify(old.item.workerIds) === JSON.stringify(item.workerIds) &&
    JSON.stringify(old.item.working) === JSON.stringify(item.working)
  ) {
    return
  }
  registry.set(item.room, {
    cursor,
    follow,
    source,
    item: { ...item, unread, questions, latestQuestion }
  })
  publish()
}
