import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { botGroupRoom } from '../../../../../shared/bots/bot-group'
import {
  botGroupReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { updateDesk } from '../chat/inbox-store'
import { prepareEmptyGroupDraft } from '../company/project-draft'
import { prepareOrder, type Order } from '../company/native-group'
import { lessonTag, pendingTag, type Seat } from './lesson'
import { lessonVersion, rememberLesson } from './lesson-origin'

export function useAction() {
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, report] = useState('')
  useEffect(() => () => pending.current?.abort(), [])
  async function run(job: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) {
      return
    }
    const controller = new AbortController()
    pending.current = controller
    report('')
    setBusy(true)
    try {
      await job(controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) {
        report(error instanceof Error ? error.message : '未完成，请回到原会话核对。')
      }
    }
    pending.current = null
    if (!controller.signal.aborted) {
      setBusy(false)
    }
  }
  return { busy, run, problem }
}

export async function confirmVersion(row: Delivery, signal: AbortSignal) {
  const rows = await updateDesk({ action: 'list' })
  signal.throwIfAborted()
  const found = rows.find((r) => r.id === row.id)
  if (!found || lessonVersion(found) !== lessonVersion(row) || found.filename !== row.filename) {
    throw new Error('作品或采用情况刚有变化，请重新核对这一版。')
  }
}

export function draftReady() {
  toast.success('已放入原生草稿。核对收件人和内容后再发送。')
}

export async function prepareLessonDraft(
  row: Delivery,
  seat: Seat,
  order: Order,
  signal: AbortSignal,
  single = false
) {
  if (!row.sha256) {
    throw new Error('这版缺少原件摘要，请先核对并另存新留版。')
  }
  let text = ''
  await prepareEmptyGroupDraft(order, signal, async () => {
    const { group, seat: recipient, members } = await prepareOrder(order, signal)
    const target = botGroupRoom(group, order.threadId)
    const original = botGroupRoom(seat.group, seat.threadId).members.find(
      (member) => member.botId === seat.personId
    )
    const tag = lessonTag(row, seat)
    const brief = order.project.brief
    if (
      order.kind !== 'work' ||
      order.peer !== null ||
      order.images?.length ||
      order.attachments?.length ||
      group.id !== seat.group.id ||
      order.threadId !== seat.threadId ||
      (order.threadId ?? group.id) !== seat.roomId ||
      order.expectedLeadId !== seat.personId ||
      recipient.botId !== seat.personId ||
      recipient.sessionId !== original?.sessionId ||
      !brief.startsWith(botGroupReplyDraft(seat.personId, tag, target, members)) ||
      botGroupSingleRecipient(brief, target, members) !== seat.personId
    ) {
      throw new Error('带教只发给选定的本人。请核对原话题、收件人和附件。')
    }
    // Source retrieval and room resolution may outlive the adoption that was on screen.
    await confirmVersion(row, signal)
    // Keep the checked personal brief. The general order also invites delegation to the team.
    text = brief.replace(tag, pendingTag(row, seat))
    return { group, text }
  })
  rememberLesson(row, seat, text, single)
}
