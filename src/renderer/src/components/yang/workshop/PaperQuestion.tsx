import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { addressedGroupDraft } from '@/components/bots/bot-group-room-tools'
import { Button } from '@/components/ui/button'
import { botGroupSingleRecipient } from '../../../../../shared/bots/bot-group-mentions'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import { officeRouting } from '../chat/room-routing'
import { explain } from '../company/elements'
import { checkRoom } from '../company/native-group'
import { prepareEmptyGroupDraft } from '../company/project-draft'
import { useCompany } from '../company/roster'
import { headOffice } from './head-office'
import { dayOf, type SessionRow } from './history'
import { markPaperRead, paperOwner } from './use-daily-paper'

/** A past reporter is a contact for questions, not the author of today's file. */
export function PaperQuestion({
  report,
  today,
  version
}: {
  report: SessionRow
  today: string
  version: string
}) {
  const company = useCompany()
  const request = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => request.current?.abort(), [])
  const room = headOffice(company)
  const { botId, sessionId } = report.turn
  const person = company.bots.find((b) => b.id === botId)
  if (
    !room ||
    room.id !== report.room ||
    room.remoteMembers?.length ||
    !person ||
    person.paused ||
    company.state !== 'ready' ||
    company.problem ||
    !room.members.some((s) => s.botId === botId && s.sessionId === sessionId)
  ) {
    return null
  }
  const project = projectOf(company.directory, room)
  if (project.archivedAt || isReleased(project, room, botId)) {
    return null
  }
  const ask = async () => {
    if (request.current) {
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    const { signal } = controller
    try {
      await prepareEmptyGroupDraft(company, signal, async () => {
        const { group, members } = await checkRoom(room, company.directory, signal)
        const author = members.find((b) => b.id === botId)
        const routing = officeRouting(company.directory, group, group.id, members)
        const prompt = `想请教你，${today} 的发现岗日报里，哪一招值得先试？需要什么样件，有哪些限制？`
        const text = addressedGroupDraft(group, members, prompt, botId, routing)
        if (
          !author ||
          author.paused ||
          author.name !== person.name ||
          dayOf(Date.now()) !== today ||
          !paperOwner(version) ||
          !text ||
          botGroupSingleRecipient(text, group, members) !== botId
        ) {
          throw new Error('日期或汇报人需要重新核对，请在群里点名。')
        }
        return { group, text }
      })
      if (!signal.aborted) {
        markPaperRead(version)
        toast.success('问题已放进总办群草稿。只带日期和问题，改好再发。')
      }
    } catch (error) {
      if (!signal.aborted) {
        toast.error(explain(error))
      }
    }
    request.current = null
    if (!signal.aborted) {
      setBusy(false)
    }
  }
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      disabled={busy}
      title={`${dayOf(report.post.createdAt)} 总办群汇报人 · 只填草稿，不带原稿正文`}
      onClick={ask}
    >
      <span className="truncate">问{person.name}</span>
    </Button>
  )
}
