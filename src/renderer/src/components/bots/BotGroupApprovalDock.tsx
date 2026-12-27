import { useTranslate } from '@/i18n/use-translate'
import { useCallback, useState } from 'react'
import { NativeChatApprovalCard } from '../native-chat/prompts/NativeChatApprovalCard'
import { NativeChatStructuredQuestionCard } from '../native-chat/prompts/NativeChatStructuredQuestionCard'
import { chatApprovalFromJournal } from '../../../../shared/native-chat/input/native-chat-interactive-prompt'
import { sayNativeChatApprovalTranslated } from '../native-chat/prompts/native-chat-interactive-prompt'
import { agentSessionPromptQuestions } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { useStructuredPromptResponseHold } from '../native-chat/prompts/use-structured-prompt-response-hold'
import type { BotGroupSession } from './BotGroupSessionReader'
import { roomQuestionSeats } from './bot-group-room-tools'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { useBots } from '@/lib/bot-catalog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export type BotGroupAsyncQuestionProps = {
  groupId: string
  threadId?: string
  botId: string
  name: string
  sessionId: string
  session: BotGroupSession
  selected: boolean
  reportWaiting: (sessionId: string, waiting: boolean) => void
}

export function BotGroupApprovalDock({
  group,
  sessions,
  threadId,
  activeRoom,
  AsyncQuestion
}: {
  group: BotGroup
  activeRoom?: BotGroup
  sessions: ReadonlyMap<string, BotGroupSession>
  threadId?: string
  AsyncQuestion?: React.ComponentType<BotGroupAsyncQuestionProps>
}): React.JSX.Element | null {
  const t = useTranslate()
  const bots = useBots()
  const { members } = group
  // Ids are random per host; the room's members are its own host's bots.
  const memberBot = (botId: string) =>
    bots.find((bot) => bot.id === botId && bot.hostId === group.hostId)
  const [asking, setAsking] = useState<ReadonlySet<string>>(() => new Set())
  const reportWaiting = useCallback((sessionId: string, waiting: boolean) => {
    setAsking((previous) => {
      if (previous.has(sessionId) === waiting) {
        return previous
      }
      const next = new Set(previous)
      if (waiting) {
        next.add(sessionId)
      } else {
        next.delete(sessionId)
      }
      return next
    })
  }, [])
  // Blocking requests keep priority. Async readers share the same selector so only the
  // selected seat mounts a form, even if several people ask at once.
  const blocking = members.filter((member) => sessions.get(member.sessionId)?.prompts.length)
  const seats =
    !blocking.length && AsyncQuestion && group.hostId === LOCAL_EXECUTION_HOST_ID
      ? roomQuestionSeats(group, activeRoom)
      : []
  const waiting = blocking.length ? blocking : seats.filter((seat) => asking.has(seat.sessionId))
  const [selected, setSelected] = useState<string | null>(null)
  const member = waiting.find((member) => member.botId === selected) ?? waiting[0]
  const session = member && sessions.get(member.sessionId)
  const prompt =
    member && session ? (
      <div
        className={
          session.prompts[0]?.body.kind === 'question' ? 'flex min-h-0 shrink flex-col' : undefined
        }
      >
        {waiting.length > 1 ? (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-4">
            <Select value={member.botId} onValueChange={setSelected}>
              <SelectTrigger className="h-8 w-fit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {waiting.map((member) => (
                  <SelectItem key={member.botId} value={member.botId}>
                    {memberBot(member.botId)?.name} {t('bots.groups.needsYou', '· Needs you')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-4 text-xs text-chat-foreground-faint">
            {memberBot(member.botId)?.name} {t('bots.groups.needsYou', '· Needs you')}
          </div>
        )}
        {blocking.length > 0 && <Request key={member.sessionId} session={session} />}
      </div>
    ) : null
  return (
    <>
      {prompt}
      {AsyncQuestion &&
        seats.map(({ botId, sessionId }) => {
          const seat = sessions.get(sessionId)
          const bot = memberBot(botId)
          return seat?.readCurrent && bot && !bot.paused ? (
            <AsyncQuestion
              key={JSON.stringify([group.id, threadId, botId, sessionId])}
              groupId={group.id}
              threadId={threadId}
              botId={botId}
              name={bot.name}
              sessionId={sessionId}
              session={seat}
              selected={member?.sessionId === sessionId}
              reportWaiting={reportWaiting}
            />
          ) : null
        })}
    </>
  )
}
function Request({ session }: { session: BotGroupSession }): React.JSX.Element | null {
  const hold = useStructuredPromptResponseHold(session.respond)
  const prompt = session.prompts[0]
  if (!prompt) {
    return null
  }
  const cancel = () => {
    void session.cancel(session.turnId ?? undefined, {
      itemId: prompt.itemId,
      expectedRevision: prompt.revision
    })
  }
  if (prompt.body.kind === 'approval') {
    return (
      <NativeChatApprovalCard
        approval={chatApprovalFromJournal(prompt.body, sayNativeChatApprovalTranslated)}
        onChoose={(optionId) => void hold.respond(prompt, { kind: 'option', optionId })}
        isSubmitting={hold.holds(prompt)}
        onCancel={cancel}
        shouldFocus={false}
      />
    )
  }
  if (prompt.body.kind === 'question') {
    return (
      <NativeChatStructuredQuestionCard
        questions={agentSessionPromptQuestions(prompt.body)}
        onAnswer={(response) => void hold.respond(prompt, response)}
        isSubmitting={hold.holds(prompt)}
        onCancel={cancel}
        shouldFocus={false}
      />
    )
  }
  return null
}
