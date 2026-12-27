// Which of a bot's conversations are its own background runs (Look around, Tidy-up), never chats.
import type { BotLookAroundStore } from './bot-look-around-store'
import { isLeisureSession } from '../../shared/yang-engines/leisure'
import { LOOK_AROUND_PROMPT_OPENING } from './bot-look-around-prompt'
import { TIDY_UP_PROMPT_OPENING } from './bot-memory-tidy-up'

export type BotBackgroundRuns = Pick<BotLookAroundStore, 'botOfLook' | 'botOfTidyUp'>

export function backgroundReadMode(runs: BotBackgroundRuns, sessionId: string) {
  if (isLeisureSession(sessionId) || runs.botOfTidyUp(sessionId) !== null) {
    return 'reply-only'
  }
  return runs.botOfLook(sessionId) !== null ? 'look-around' : null
}

type RunRecord = {
  sessionId: string
  conversationName?: string
  conversationNameSource?: 'user'
  lastTurn?: { prompt?: string }
}

/** A run the store knows; or a run from before the store kept every run's session, known by the
 *  name Orca gave it and the prompt it opens with. */
export function isBotBackgroundRun(runs: BotBackgroundRuns, record: RunRecord): boolean {
  if (isLeisureSession(record.sessionId)) {
    return true
  }
  if (runs.botOfLook(record.sessionId) !== null || runs.botOfTidyUp(record.sessionId) !== null) {
    return true
  }
  if (record.conversationNameSource === 'user') {
    return false
  }
  const prompt = record.lastTurn?.prompt ?? ''
  return (
    (record.conversationName === 'Look around' && prompt.includes(LOOK_AROUND_PROMPT_OPENING)) ||
    (record.conversationName === 'Tidy-up' && prompt.includes(TIDY_UP_PROMPT_OPENING))
  )
}
