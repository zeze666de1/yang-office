import { useEffect, useSyncExternalStore } from 'react'
import type { FollowUp, QuestionCursor } from '../cube/questions'
import { seatReplyPreview } from './room-receipts'
import {
  createBotGroupJournalIndexer,
  type BotGroupTurn
} from '../../../../../shared/bots/bot-group'
import { isImageOperation } from '../../../../../shared/native-chat/transcript/images/native-chat-generated-image'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../../shared/agent-session/journal/agent-session-journal-types'

export type RoomSignal = {
  room: string
  group: string
  title: string
  by: string
  text: string
  at: number
  working: string[]
  workerIds?: string[]
  unread: boolean
  questions?: readonly FollowUp[]
  latestQuestion?: boolean
  opened?: { saved: string; text: string }
  watched?: { saved: string; text: string; botId: string; sessionId: string }
}

type PreviewSource = { turn: BotGroupTurn; at: number; saved: string }
// Compare the fields used by readBotGroupDisplayTurn without serializing a frozen journal.
export function samePreviewSource(a?: PreviewSource, b?: PreviewSource) {
  const x = a?.turn
  const y = b?.turn
  return (
    a?.saved === b?.saved &&
    a?.at === b?.at &&
    x?.operationId === y?.operationId &&
    x?.botId === y?.botId &&
    x?.sessionId === y?.sessionId &&
    x?.reply === y?.reply &&
    x?.resumedBy === y?.resumedBy &&
    x?.openerKeepsTurn === y?.openerKeepsTurn &&
    x?.frozenItems === y?.frozenItems &&
    JSON.stringify(x?.workerDispatchIds) === JSON.stringify(y?.workerDispatchIds)
  )
}
export const registry = new Map<
  string,
  { item: RoomSignal; cursor: string; follow: QuestionCursor; source?: PreviewSource }
>()
const listeners = new Set<() => void>()
let current: readonly RoomSignal[] = []
export function publish() {
  current = Array.from(registry.values(), (v) => v.item).sort((a, b) => b.at - a.at)
  for (const listener of listeners) {
    listener()
  }
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function useRoomSignals() {
  return useSyncExternalStore(subscribe, () => current)
}

// SeatWatch already observes this journal for approvals. The page or the seat may arrive first.
export function useRoomSeatPreview(
  room: string | undefined,
  botId: string,
  sessionId: string,
  current: boolean,
  journal: {
    items: readonly AgentJournalRenderItem[]
    submissions: readonly AgentJournalSubmission[]
  }
) {
  const source = useSyncExternalStore(subscribe, () => {
    const candidate = room ? registry.get(room)?.source : undefined
    return candidate?.turn.sessionId === sessionId && candidate.turn.botId === botId
      ? candidate
      : undefined
  })
  const { items, submissions } = journal
  useEffect(() => {
    if (!room || !source || !current) {
      return undefined
    }
    const row = registry.get(room)
    if (
      row?.source !== source ||
      !(source.turn.frozenItems ?? items).some(
        ({ body }) => body.kind === 'message' && body.blocks.some(isImageOperation)
      )
    ) {
      return undefined
    }
    const { turn, at, saved } = source
    const read = turn.frozenItems
      ? undefined
      : createBotGroupJournalIndexer()({ items, submissions }, [turn.operationId])
    const text = seatReplyPreview(turn, at, read)
    if (!text) {
      return undefined
    }
    row.item = { ...row.item, watched: { saved, text, botId, sessionId } }
    publish()
    return () => {
      if (registry.get(room) === row) {
        row.item = { ...row.item, watched: undefined }
        publish()
      }
    }
  }, [room, source, botId, sessionId, current, items, submissions])
}
