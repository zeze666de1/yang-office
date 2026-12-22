import { useMemo, useState } from 'react'
import { useStructuredAgentSessionMessages } from '@/components/native-chat/conversation/projection/use-structured-agent-session-messages'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { Button } from '@/components/ui/button'
import { botTarget } from '@/lib/bot-hosts'
import { agentSessionCurrentContextRows } from '../../../../../shared/agent-session/conversation-context/agent-session-context-clear'
import { isRootAgentJournalItem } from '../../../../../shared/agent-session/journal/agent-session-journal-producer'
import { journalRowReplyText } from '../../../../../shared/agent-session/view/messages/antigravity-invented-user-turn'
import { redactBotText } from '../../../../../shared/bots/bot-text-scan'
import type { Bot } from '../../../../../shared/bot-types'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { HistoryLine } from '../../../../../shared/yang-history'
import { GameArt } from '../illustration'
import { dateLabel } from './reader'

type CurrentLine = Pick<HistoryLine, 'role' | 'at' | 'text'> & { id: string }

// Use the existing visible tail. No chat creation, read receipt, composer or agent activation.
export function recentLetters(messages: readonly NativeChatMessage[]) {
  const shown: CurrentLine[] = []
  for (let i = messages.length - 1; i >= 0 && shown.length < 4; i--) {
    const m = messages[i]
    if (
      !isRootAgentJournalItem(m) ||
      (m.role !== 'user' && m.role !== 'assistant') ||
      m.automationRun ||
      m.orcaNotice ||
      m.agentStart ||
      m.from ||
      m.asker
    ) {
      continue
    }
    const source = m.blocks
      .flatMap((block) =>
        block.type === 'text' && !block.botContext
          ? [journalRowReplyText(m.id, m.role, block.text)]
          : []
      )
      .join('\n')
    const text = redactBotText(source).text.trim()
    if (text) {
      shown.push({
        id: m.id,
        role: m.role,
        at: m.timestamp,
        text: text.length > 360 ? `${text.slice(0, 360)}…` : text
      })
    }
  }
  return shown.toReversed()
}

function CurrentPreview({ bot, session }: { bot: Bot; session: string }) {
  const { readCurrent, state } = useStructuredAgentSessionRead({
    sessionId: session,
    target: botTarget(bot),
    isVisible: true,
    isViewed: false
  })
  const current = useMemo(
    () => agentSessionCurrentContextRows(state.items, state.submissions),
    [state.items, state.submissions]
  )
  const messages = useStructuredAgentSessionMessages(current.items, [], current.submissions)
  const rows = readCurrent ? recentLetters(messages) : []
  if (!rows.length) {
    return (
      <p role="status">
        {readCurrent ? '近期没有可见的私聊文字。' : '近期消息还没读到，可打开原会话核对。'}
      </p>
    )
  }
  return <CurrentRows rows={rows} name={bot.name} />
}

export function CurrentRows({
  rows,
  name
}: {
  rows: ReturnType<typeof recentLetters>
  name: string
}) {
  return (
    <div className="yh-recent">
      {rows.map((line) => (
        <article key={line.id} data-speaker={line.role}>
          <b>{line.role === 'user' ? '我' : name}</b> · {dateLabel(line.at)}
          <p dir="auto">{line.text}</p>
        </article>
      ))}
    </div>
  )
}

export function Current({ bot, onChat }: { bot: Bot; onChat: (id: string) => void }) {
  const [compare, show] = useState(false)
  return (
    <section className="ga-panel yh-note">
      <div className="yh-controls">
        <GameArt name="chat" size={26} />
        <h3>现在 · 本人私聊</h3>
      </div>
      {bot.chatSessionId ? (
        <>
          <Button
            size="sm"
            variant="outline"
            aria-expanded={compare}
            onClick={() => show(!compare)}
          >
            {compare ? '收起对照' : '和最近的私聊对照'}
          </Button>
          {compare && (
            <CurrentPreview bot={bot} session={bot.chatSessionId} key={bot.chatSessionId} />
          )}
        </>
      ) : (
        <p>还没找到现在的会话。点下方按钮可以和本人开聊。</p>
      )}
      <Button className="ga-button p-3" variant="ghost" onClick={() => onChat(bot.id)}>
        <GameArt name="mail" size={21} />
        {bot.chatSessionId ? '回本人原会话' : '找本人聊聊'}
      </Button>
    </section>
  )
}
