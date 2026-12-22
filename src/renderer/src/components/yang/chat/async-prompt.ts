import { useMemo } from 'react'
import { useBotSessionPrompt } from '@/components/bots/use-bot-session-prompt'
import { useNativeChatAsyncQuestions } from '@/components/native-chat/prompts/use-native-chat-async-questions'
import { useStructuredAgentSessionAsyncQuestionSkip } from '@/components/native-chat/prompts/use-structured-agent-session-async-question-skip'
import { sendStructuredAgentSessionMessage } from '@/components/native-chat/session/structured/delivery/structured-agent-session-message-sender'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { readBotGroupsForOpen } from '@/lib/bot-group-list'
import { readHostBots } from '@/lib/bot-catalog'
import { groupPost } from '@/components/bots/bot-group-room-tools'
import type { BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { addressedAnswer } from './room-routing'
import { projectStructuredAgentSessionMessages } from '../../../../../shared/agent-session/view/structured-agent-session-message-projection'
import { isStructuredAgentSessionAsyncQuestionRow } from '../../../../../shared/agent-session/view/structured-agent-session-async-questions'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { nativeChatAskDismissKey } from '../../../../../shared/native-chat/input/questions/native-chat-ask-dismiss-key'
import { asyncQuestionSourceScope } from '../../../../../shared/native-chat/input/native-chat-ask'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import type { OfficeRequest } from './inbox-store'
import { currentDirectory } from '../company/directory-store'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'

const host = { hostId: LOCAL_EXECUTION_HOST_ID } as const
const target = botTarget(host)

// Nonblocking questions live in the transcript. Read the very same snapshot as the
// approval dock, so an incoming approval can temporarily take its place.
export function useOfficePrompt(sessionId: string) {
  const active = useBotSessionPrompt(host, sessionId)
  const { current, journal, prompt } = active
  const skip = useStructuredAgentSessionAsyncQuestionSkip(target, sessionId)
  const messages = useMemo(
    () =>
      projectStructuredAgentSessionMessages(
        journal.items.filter(isStructuredAgentSessionAsyncQuestionRow),
        [],
        journal.submissions
      ),
    [journal.items, journal.submissions]
  )
  const sourceScope = asyncQuestionSourceScope({
    kind: 'journal',
    agent: null,
    sessionId,
    epoch: journal.epoch
  })
  const paneKey = chatPaneKey(sessionId)
  const ask = useNativeChatAsyncQuestions({
    paneKey,
    sourceKey: sourceScope,
    sourceScope,
    viewKey: paneKey,
    messages,
    settled: current && !prompt,
    skip
  })
  const key = nativeChatAskDismissKey(ask.prompt)
  const id = prompt
    ? JSON.stringify([sessionId, prompt.itemId, prompt.revision])
    : key
      ? JSON.stringify([sessionId, 'async', englishTextHash(key)])
      : null
  return { ...active, ask, id }
}

// The native card formats a normal reply. Group replies must also enter the
// group's own log, including when a colleague took over from the original lead.
export async function sendOfficeAnswer(request: OfficeRequest, text: string) {
  const { botId, sessionId, groupId, threadId } = request
  if (!groupId) {
    const person = readHostBots(host.hostId).find((b) => b.id === botId)
    if (!person || person.paused || person.chatSessionId !== sessionId) {
      return null
    }
    const sent = sendStructuredAgentSessionMessage({
      sessionId,
      target,
      text,
      callerKeepsText: true
    })
    return (await sent?.outcome) === 'recorded' ? sent : null
  }
  const group = (await readBotGroupsForOpen(host.hostId))?.find((g) => g.id === groupId)
  if (!group) {
    return null
  }
  const project = projectOf(currentDirectory(), group)
  const team = readHostBots(host.hostId)
  if (
    project.archivedAt ||
    isReleased(project, group, botId) ||
    !team.some((b) => b.id === botId && !b.paused)
  ) {
    return null
  }
  const body = addressedAnswer(group, team, request, text)
  if (!body) {
    return null
  }
  const post = groupPost(group, threadId, createBrowserUuid(), body, [], 'steer')
  const { message } = await callBotRpc<{ message: BotGroupMessage }>(
    group,
    'bots.groups.send',
    post
  )
  return message.turns.some((t) => t.sessionId === sessionId && !t.error) ? message : null
}
