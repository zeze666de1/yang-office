import { useEffect, useRef, useState } from 'react'
import {
  readNativeChatReplyTarget,
  setNativeChatReplyTarget
} from '@/components/native-chat/composer/reply/native-chat-reply-target'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  requestNativeChatMessageReveal
} from '@/components/native-chat/composer/reply/native-chat-reply-context'
import { dismissQuestion } from '../chat/room-signals'
import { GameArt } from '../illustration'
import { Key } from './Keys'
import { labelFor, shortTime, type Cube } from './navigation'
import type { FollowUp } from './questions'
import { draftQuestionReply } from './question-draft'

export function GroupQuestion({ item, cube }: { item: FollowUp; cube: Cube }) {
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const target = { kind: 'room', id: item.room, question: item.id } as const
  const group = cube.groups.find((g) => g.id === item.group)
  const name = cube.names.get(item.botId) ?? item.name
  const open = () => cube.chat(target)
  const reply = async (choice?: string) => {
    if (!group || active.current) {
      return
    }
    const abort = new AbortController()
    active.current = abort
    wait(true)
    report('')
    try {
      const replyId = await draftQuestionReply(item, group, choice, abort.signal)
      if (!abort.signal.aborted) {
        cube.chat({ ...target, replyId })
      }
    } catch (e) {
      if (!abort.signal.aborted) {
        report(e instanceof Error ? e.message : '还没能核对提问，请回原话题看一眼。')
      }
    }
    active.current = null
    if (!abort.signal.aborted) {
      wait(false)
    }
  }
  return (
    <article className="ga-scroll space-y-2 p-3" aria-label={`${name} 在群里问你`}>
      <div className="flex items-center gap-1">
        <GameArt name="chat" size={30} />
        <div className="min-w-0 flex-1">
          <b className="block truncate">{name} 问你</b>
          <span className="block truncate text-xs text-muted-foreground">
            {labelFor(target, cube)} · 第 {item.sequence} 条 · {shortTime(item.at)}
          </span>
        </div>
        <Key
          icon="close"
          size={18}
          label="收起这条追问"
          disabled={busy}
          onClick={() => dismissQuestion(item)}
        >
          收起
        </Key>
      </div>
      <p className="whitespace-pre-wrap break-all font-semibold">{item.question}</p>
      {!!item.options.length && (
        <>
          <p className="text-xs text-muted-foreground">选一句填进原话题，能改，等你发送。</p>
          <div className="flex flex-wrap gap-1">
            {[...new Set(item.options)].map((option) => (
              <button
                key={option}
                type="button"
                className="ga-button ga-press max-w-full px-3 py-2 text-left text-xs font-semibold whitespace-pre-wrap break-all disabled:opacity-50"
                disabled={busy || !group}
                onClick={() => void reply(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Key icon="chat" size={18} disabled={busy} onClick={open}>
          回原帖
        </Key>
        <Key icon="answer" size={18} disabled={busy || !group} onClick={() => void reply()}>
          自己写回复
        </Key>
      </div>
      {busy && (
        <span role="status" className="text-xs">
          核对原话题和收件人…
        </span>
      )}
      {error && (
        <p role="alert" className="text-xs break-all text-destructive">
          {error}
        </p>
      )}
    </article>
  )
}

// A loaded native row knows its real message id. Keep the original post accessible here
// even while the virtual list has not rendered that turn.
export function QuestionOrigin({ item, replyId }: { item: FollowUp; replyId?: string }) {
  const anchor = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const pane = anchor.current?.parentElement
    if (!pane) {
      return undefined
    }
    let landed = false
    const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + item.room
    const locate = () => {
      const section = pane.querySelector<HTMLElement>(
        `[data-office-chat="${CSS.escape(`room:${item.room}`)}"] [data-group-turn="${CSS.escape(item.operationId)}"][data-group-bot="${CSS.escape(item.botId)}"]`
      )
      if (!section) {
        return
      }
      const rows = [
        ...section.querySelectorAll<HTMLElement>('[data-native-chat-message-id]')
      ].filter((row) => row.textContent?.includes('【问你】'))
      const row =
        rows.findLast((r) => r.textContent?.includes(item.question)) ??
        (rows.length === 1 ? rows[0] : undefined)
      const messageId = row?.dataset.nativeChatMessageId
      if (
        !messageId ||
        !requestNativeChatMessageReveal(section, { messageId }, { probe: landed })
      ) {
        return
      }
      landed = true
      // A restored journal can replace the saved summary row. Only rebind the
      // quote this click created, never a later selection or a cancelled reply.
      const current = readNativeChatReplyTarget(scope)
      if (
        replyId &&
        current?.id === replyId &&
        current.groupBotId === item.botId &&
        current.messageId !== messageId
      ) {
        setNativeChatReplyTarget(scope, { ...current, messageId })
      }
    }
    // The native event originates on the nested transcript and doesn't bubble.
    pane.addEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, locate, true)
    locate()
    return () => pane.removeEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, locate, true)
  }, [item.room, item.operationId, item.botId, item.question, replyId])
  return (
    <details
      ref={anchor}
      className="scrollbar-sleek max-h-36 shrink-0 overflow-auto bg-muted px-3 py-1.5 text-xs"
      aria-label="原帖追问"
    >
      <summary className="cursor-pointer truncate font-semibold">
        原帖 #{item.sequence} · {item.name} · {item.question}
      </summary>
      <p className="mt-1 whitespace-pre-wrap break-all">{item.reply}</p>
    </details>
  )
}
