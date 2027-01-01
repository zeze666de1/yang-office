import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useHostBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { botTarget } from '@/lib/bot-hosts'
import { NativeChatQuestionCard } from '@/components/native-chat/prompts/NativeChatQuestionCard'
import { useOfficePrompt, sendOfficeAnswer } from './async-prompt'
import { NativeChatApprovalCard } from '@/components/native-chat/prompts/NativeChatApprovalCard'
import { NativeChatStructuredQuestionCard } from '@/components/native-chat/prompts/NativeChatStructuredQuestionCard'
import { sayNativeChatApprovalTranslated } from '@/components/native-chat/prompts/native-chat-interactive-prompt'
import { chatApprovalFromJournal } from '../../../../../shared/native-chat/input/native-chat-interactive-prompt'
import { agentSessionPromptQuestions } from '../../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { LOCAL_EXECUTION_HOST_ID as local } from '../../../../../shared/execution-host/execution-host'
import {
  reportIssue,
  reportPrompt,
  answerOnce,
  useOfficeInbox,
  updateDesk,
  type OfficeRequest
} from './inbox-store'
import { dismissQuestionToast } from '../skin/chat-notifications'
import { RoomCollector } from './RoomCollector'
import { reportRoomWorker, useRoomSeatPreview } from './room-signals'

export { useOfficeInbox, type OfficeRequest }
type Seat = Omit<OfficeRequest, 'id' | 'kind'>
const host = { hostId: local } as const

function SeatWatch({ seat }: { seat: Seat }) {
  const { sessionId } = seat
  const { prompt, current, working, id, journal } = useOfficePrompt(sessionId)
  const room = seat.threadId ?? seat.groupId
  useRoomSeatPreview(room, seat.botId, sessionId, current && !working, journal)
  useEffect(() => {
    if (!room || !current || !working || id) {
      return undefined
    }
    return reportRoomWorker(room, seat.botId, seat.name)
  }, [room, current, working, id, seat.botId, seat.name])
  const kind = prompt?.body.kind ?? 'question'
  useEffect(
    () => () => {
      reportPrompt(sessionId, null)
    },
    [sessionId]
  )
  useEffect(() => {
    if (current) {
      reportPrompt(
        sessionId,
        id && (kind === 'question' || kind === 'approval') ? { ...seat, id, kind } : null
      )
    }
  }, [sessionId, seat, id, kind, current])
  return null
}

export function OfficeInboxBridge() {
  const ready = useAppStoreKey('workspaceSessionReady')
  const bots = useHostBots(local)
  const groups = useBotGroups()
  const { seats, rooms } = useMemo(() => {
    const seats = new Map<string, Seat>()
    const rooms: { group: (typeof groups)[number]; threadId?: string }[] = []
    for (const bot of bots) {
      if (bot.chatSessionId) {
        seats.set(bot.chatSessionId, {
          botId: bot.id,
          name: bot.name,
          sessionId: bot.chatSessionId
        })
      }
    }
    for (const group of groups) {
      if (group.hostId !== local) {
        continue
      }
      for (const room of [group, ...(group.threads ?? [])]) {
        const threadId = room === group ? undefined : room.id
        rooms.push({ group, threadId })
        for (const { botId, sessionId } of room.members) {
          const person = bots.find((b) => b.id === botId)
          if (person) {
            seats.set(sessionId, {
              botId,
              name: person.name,
              groupId: group.id,
              threadId,
              sessionId
            })
          }
        }
      }
    }
    return { seats: [...seats.values()], rooms }
  }, [bots, groups])
  useEffect(() => {
    if (!ready) {
      return
    }
    void updateDesk({ action: 'list' }).then(
      () => reportIssue('desk', null),
      () => reportIssue('desk', '交付柜暂时不可用。')
    )
  }, [ready])
  if (!ready) {
    return null
  }
  return (
    <>
      {seats.map((seat) => (
        <SeatWatch key={seat.sessionId} seat={seat} />
      ))}
      {rooms.map(({ group, threadId }) => (
        <RoomCollector key={threadId ?? group.id} group={group} threadId={threadId} bots={bots} />
      ))}
    </>
  )
}

type AnswerProps = {
  requestId?: string
  onPerson?: (id: string) => void
  onProject?: (id: string) => void
}

// The request may have arrived on another page before the phone opened.
function dismissAnswerNotice(card: HTMLElement | null) {
  dismissQuestionToast(card?.dataset.officeAnswer)
}

function Answer({ request, onProject, onPerson }: { request: OfficeRequest } & AnswerProps) {
  const { pending } = useOfficeInbox()
  const { prompt, respond, holds, cancelPrompt, current, ask, id } = useOfficePrompt(
    request.sessionId
  )
  const room = request.threadId ?? request.groupId
  if (!current || (!prompt && !ask.prompt) || id !== request.id) {
    return (
      <p role="status" className="p-2 text-sm">
        正在核对原请求…
      </p>
    )
  }
  const submit = (send: () => Promise<unknown>) => {
    void answerOnce(request.id, send).catch(() => toast.error('暂未确认，请在原卡片核对答复。'))
  }
  const common = {
    isSubmitting: pending.has(request.id) || (prompt ? holds(prompt) : ask.answerPending),
    shouldFocus: false,
    onCancel: () => (prompt ? submit(() => cancelPrompt(prompt)) : ask.dismiss())
  }
  return (
    <article
      ref={dismissAnswerNotice}
      data-office-answer={request.id}
      className="min-w-0 rounded-lg border bg-card p-2"
    >
      <div className="mb-2 flex items-center gap-2 text-sm">
        <b className="min-w-0 flex-1 truncate">
          {request.name} · {room ? '项目群' : '单聊'}
        </b>
        {room && onProject && (
          <Button variant="ghost" size="xs" onClick={() => onProject(room)}>
            回原群
          </Button>
        )}
        {!room && onPerson && (
          <Button variant="ghost" size="xs" onClick={() => onPerson(request.botId)}>
            回单聊
          </Button>
        )}
      </div>
      {ask.prompt &&
        ask.prompt.questions.length === 1 &&
        ask.prompt.questions[0].options.length > 0 && (
          <p className="mb-1 px-1 text-xs text-muted-foreground">
            点选项直接回给{request.name}，也能自己写。
          </p>
        )}
      {!prompt ? (
        ask.prompt && (
          <NativeChatQuestionCard
            {...common}
            memoryKey={request.id}
            prompt={ask.prompt}
            onAnswer={(selections) => {
              const form = ask.prompt
              if (form) {
                submit(() => sendOfficeAnswer(request, form, selections))
              }
            }}
          />
        )
      ) : prompt.body.kind === 'approval' ? (
        <NativeChatApprovalCard
          {...common}
          approval={chatApprovalFromJournal(prompt.body, sayNativeChatApprovalTranslated)}
          onChoose={(optionId) => submit(() => respond(prompt, { kind: 'option', optionId }))}
        />
      ) : (
        prompt.body.kind === 'question' && (
          <NativeChatStructuredQuestionCard
            {...common}
            memoryKey={request.id}
            attachTo={{
              target: botTarget(host),
              paneKey: `office-answer:${request.id}`,
              tabId: `office-answer:${request.sessionId}`,
              sessionId: request.sessionId,
              runtimeEnvironmentId: null
            }}
            questions={agentSessionPromptQuestions(prompt.body)}
            onAnswer={(response) => submit(() => respond(prompt, response))}
          />
        )
      )}
    </article>
  )
}

export function OfficeAnswers(props: AnswerProps) {
  const { requests } = useOfficeInbox()
  return (
    <div className="min-w-0 space-y-2">
      {requests
        .filter((r) => !props.requestId || r.id === props.requestId)
        .map((r) => (
          <Answer {...props} key={r.id} request={r} />
        ))}
    </div>
  )
}
