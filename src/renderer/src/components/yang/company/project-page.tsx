import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, FilePenLine, MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { LazyBotGroupMembersDialog } from '@/components/bots/lazy-bot-dialogs'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { ProjectHostSetup } from '../../../../../shared/project/project-types'
import { botGroupMemberBots } from '../../../../../shared/bots/bot-sidebar-entries'
import {
  changeProject,
  taskFor,
  isReleased,
  projectOf,
  saveProject,
  type Project,
  type ProjectLink
} from '../../../../../shared/yang-company/directory'
import { localProjectLink } from '../chat/room-sources'
import { commitDirectory, currentDirectory } from './directory-store'
import { Choice, Field, Problem, box, explain, heading, hint, row } from './elements'
import { prepareGroupDraft } from './project-draft'
import { useProjectWork, WorkList, History } from './project-activity'
import { bindLead, postOrder, addThread, checkRoom, type Order } from './native-group'
import { editedBrief, previewAssignment, rememberRecipients } from './office-address'
import {
  teamLabels,
  ProjectBinding,
  TemporarySeats,
  ProjectTeam,
  ProjectNotes
} from './project-team'
import type { CompanyEntry } from './index'
import { ProjectFiles } from './project-files'
import { ProjectRoomButton } from './project-room-button'
import type { Company } from './roster'
type ProjectAction = 'bind' | 'draft' | 'send' | 'thread' | 'seat' | 'archive'
export type ProjectProps = {
  company: Company
  catalog: readonly { id: string; displayName: string }[]
  setups: readonly ProjectHostSetup[]
  initialLink?: ProjectLink
  showPerson: (id: string) => void
  report: (source: Omit<CompanyEntry, 'tab'>) => void
  onProject: (id: string) => void
  onProjectRoom: (id: string) => void
  inspect: (id: string | null) => void
}
export function ProjectPage(props: ProjectProps & { room: BotGroup; initialRoomId: string }) {
  const { room, company, inspect, onProject, catalog, setups, initialLink, initialRoomId } = props
  const members = useMemo(() => botGroupMemberBots(room, company.bots), [room, company.bots])
  const work = useProjectWork(room, members)
  const [before, setBefore] = useState(company.directory)
  const [draft, setForm] = useState(() => {
    const project = projectOf(before, room)
    return before.projects.some((p) => p.groupId === room.id)
      ? project
      : { ...project, ...initialLink }
  })
  const linked = localProjectLink(draft, setups)?.binding
  const form = linked ? { ...draft, ...linked } : draft
  const [target, setTarget] = useState(initialRoomId)
  const [sent, setSent] = useState<string | null>(null)
  const [peer, setPeer] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const archived = Boolean(form.archivedAt)
  const ready = company.state === 'ready' && work.ready
  const stale = before !== company.directory
  const local = !room.remoteMembers?.length
  const canArchive = ready && !work.busy && local && !stale
  const names = new Map(company.people.map((p) => [p.id, p]))
  const labels = teamLabels(members, names)
  const available = labels.filter(
    ([id]) => !isReleased(form, room, id) && !members.find((b) => b.id === id)?.paused
  )
  const memberIds = new Set(available.map(([id]) => id))
  const invalidLead = Boolean(form.leadId && !memberIds.has(form.leadId))
  const invalidPeer = Boolean(peer && !memberIds.has(peer))
  const blocked = stale || !!company.problem || !local || company.state !== 'ready' || pending
  const task = { ...form, ...taskFor(form, target) }
  const fingerprint = JSON.stringify([
    target,
    task.projectSource ?? task.projectId,
    task.brief.trim(),
    task.acceptance,
    task.due,
    task.leadId,
    peer
  ])
  const preview = previewAssignment(room, company.bots, before, task, peer)
  const invalid = blocked || invalidPeer || !preview.leadId
  function chooseTarget(id: string) {
    setTarget(id)
    setPeer(null)
    setError(null)
    setMessage('')
  }
  function change(values: Partial<Project>) {
    if (values.leadId === peer) {
      setPeer(null)
    }
    setForm(changeProject(draft, target, values))
    setMessage('')
    setError(null)
  }
  function save(next: Project, source = room): boolean {
    try {
      const saved = rememberRecipients(next, source, company.bots, before)
      const updated = saveProject(before, source, saved)
      commitDirectory(before, updated)
      const now = currentDirectory()
      setBefore(now)
      setForm(projectOf(now, source))
      setError(null)
      setMessage(
        next.archivedAt
          ? '已归档，原群和交接资料保留。'
          : archived
            ? '已恢复到项目列表。'
            : '已保存到本机项目资料。'
      )
      return true
    } catch (err) {
      setError(explain(err))
      return false
    }
  }
  function run(action: ProjectAction, next = form) {
    if (request.current || blocked) {
      return
    }
    request.current = new AbortController()
    const { signal } = request.current
    setPending(true)
    setMessage('')
    setError(null)
    async function execute() {
      if (action === 'bind') {
        const candidate = {
          ...form,
          title: form.title?.trim() || undefined,
          kind: form.kind ?? ('project' as const)
        }
        saveProject(before, room, candidate)
        const saved = await bindLead(room, candidate, before, signal)
        if (save(candidate, saved)) {
          setMessage('已绑定原群，牵头人已与原群默认回复人同步。')
        } else {
          setMessage('原群默认回复人已更新，本机资料未同步，请重新打开核对。')
        }
        return
      }
      if (action === 'thread') {
        const { threadId } = await addThread(room, before, signal)
        if (!signal.aborted) {
          chooseTarget(threadId)
          setMessage('已开独立话题，成员各用新会话。')
        }
        return
      }
      if (action === 'seat' || action === 'archive') {
        if (!canArchive) {
          return
        }
        const { group } = await checkRoom(room, before, signal)
        if (!signal.aborted) {
          save(next, group)
        }
        return
      }
      const order: Order = {
        room,
        // Pass the unprojected ID so dispatch rechecks the same registration even if
        // Orca changes the visible project ID again while preparing this order.
        project: { ...task, projectId: draft.projectId },
        expectedLeadId: task.briefRecipientId ?? preview.leadId,
        peer,
        kind: 'work',
        directory: before,
        threadId: target === room.id ? undefined : target
      }
      if (action === 'draft') {
        if (!save(form)) {
          return
        }
        await prepareGroupDraft({ ...order, directory: currentDirectory() }, signal)
      } else {
        const receipt = await postOrder(order, signal)
        if (!signal.aborted) {
          setSent(fingerprint)
          setMessage(`已记录在原话题第 ${receipt.sequence} 条，执行进展看原群回执。`)
          // Closing the receipt should reveal this project even when sent from the office list.
          props.onProjectRoom(room.id)
        }
      }
      if (!signal.aborted) {
        onProject(target)
      }
    }
    return execute()
      .catch((err: unknown) => {
        if (!signal.aborted) {
          setError(explain(err))
        }
      })
      .finally(() => {
        request.current = null
        if (!signal.aborted) {
          setPending(false)
        }
      })
  }
  return (
    <>
      {work.merged.readers}
      <div className={row}>
        <Button size="sm" variant="ghost" onClick={() => inspect(null)}>
          <ArrowLeft /> 项目
        </Button>
        <h3 className="min-w-0 flex-1 truncate text-base font-semibold">{room.name}</h3>
        <Button size="xs" variant="ghost" onClick={() => props.report({ groupId: target })}>
          请总经理协调
        </Button>
        <Button size="sm" onClick={() => onProject(target)}>
          <MessagesSquare /> 进原群
        </Button>
        <ProjectRoomButton archived={archived} id={room.id} visit={props.onProjectRoom} />
      </div>
      <ProjectTeam
        room={room}
        company={company}
        form={form}
        labels={labels}
        showPerson={props.showPerson}
        ready={ready}
        busy={work.busy}
        pending={pending || stale}
        onDirectory={setBefore}
        edit={() => setEditing(true)}
      />
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <section className={box}>
          <h4 className={heading}>
            {form.archivedAt
              ? `归档于 ${new Date(form.archivedAt).toLocaleDateString('zh-CN')}`
              : '交办与协作'}
          </h4>
          {archived ? (
            <>
              <p>{form.brief || '详见原群记录'}</p>
              <p className={hint}>
                主责 · {names.get(form.leadId ?? '')?.name ?? '请查原群'}{' '}
                {form.due && ` · ${form.due}`}
              </p>
              {form.acceptance && <p className={hint}>验收要求 · {form.acceptance}</p>}
              <p className="whitespace-pre-wrap text-sm">{form.handover}</p>
              <Button
                variant="outline"
                size="sm"
                disabled={stale}
                onClick={() => save({ ...form, archivedAt: null })}
              >
                恢复到项目列表
              </Button>
            </>
          ) : (
            <>
              <div className={row}>
                <span className={hint}>
                  牵头 · {names.get(form.leadId ?? '')?.name ?? '请在下方选择主责或点名一人'}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={blocked}
                  onClick={() => void run('thread')}
                >
                  开独立话题
                </Button>
              </div>
              <div className="grid gap-3 @lg:grid-cols-2">
                <Choice
                  label="交办到"
                  value={target}
                  options={[
                    [room.id, '项目主群'],
                    ...(room.threads ?? []).map((t, i): [string, string] => [
                      t.id,
                      t.title || `话题 ${i + 1}`
                    ])
                  ]}
                  onChange={chooseTarget}
                />
                <Choice
                  label="本次横向协作"
                  value={invalidPeer ? '-' : (peer ?? '-')}
                  options={[['-', '由主责安排'], ...available.filter(([id]) => id !== form.leadId)]}
                  onChange={(v) => setPeer(v === '-' ? null : v)}
                />
              </div>
              <Field label="交办内容">
                <Textarea
                  rows={3}
                  maxLength={1200}
                  value={task.brief}
                  onChange={(e) =>
                    change(editedBrief(task, e.target.value, room, company.bots, before))
                  }
                  placeholder="一句话交代就好。开头可用 @工牌名 或 @原名 点一位同事"
                />
              </Field>
              {preview.recipient && <p className={heading}>本次先交给 · {preview.recipient}</p>}
              <Problem message={preview.problem ?? null} />
              <p className={hint}>
                短问直接答。需要帮手时由牵头人分工，跨部门由双方总监商定，授权后经办人直接交接。
              </p>
              <div className={row}>
                <Button
                  size="sm"
                  disabled={invalid || sent === fingerprint}
                  onClick={() => void run('send')}
                >
                  {pending ? '正在核对' : '交办到原群'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={invalid}
                  onClick={() => void run('draft')}
                >
                  <FilePenLine />
                  保存并带入群草稿
                </Button>
                <Button size="sm" variant="ghost" disabled={blocked} onClick={() => save(form)}>
                  保存资料
                </Button>
              </div>
              <p className={hint}>
                所选话题的成员可见。交办只发本次内容。需要再编辑或加附件时可带入群草稿。
              </p>
              <ProjectNotes
                form={task}
                change={change}
                canArchive={canArchive && !company.problem}
                archive={() => void run('archive', { ...form, archivedAt: Date.now() })}
              />
            </>
          )}
        </section>
        {!archived && (
          <ProjectBinding
            room={room}
            form={form}
            catalog={catalog}
            setups={setups}
            company={company}
            labels={available}
            change={change}
            onBind={() => void run('bind')}
            disabled={blocked || invalidLead}
          />
        )}
        <TemporarySeats
          form={form}
          company={company}
          room={room}
          disabled={!canArchive || blocked}
          showPerson={props.showPerson}
          save={(next) => void run('seat', next)}
        />
        {message && (
          <p className={hint} role="status">
            {message}
          </p>
        )}
        <Problem
          message={
            stale
              ? '资料已变化，请返回列表重新核对。'
              : invalidLead || invalidPeer
                ? '成员已变化，请重新选择。'
                : error
          }
        />
      </fieldset>
      <WorkList work={work} accepted={sent === fingerprint} blocked={error} />
      <ProjectFiles room={room} open={onProject} />
      <History key={target} room={room} open={onProject} initialRoomId={target} />
      {editing && (
        <LazyBotGroupMembersDialog
          group={room}
          availableBots={company.bots}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  )
}
