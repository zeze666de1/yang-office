import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { handoffCopies } from '../building/stations/editions'
import { updateDesk } from '../chat/inbox-store'
import { prepareGroupDraft } from '../company/project-draft'
import { useCompany, type Company } from '../company/roster'
import { References, Replies } from './LessonReceipts'
import { GameArt } from '../illustration'
import { getKnowledgeContext, type KnowledgeContext } from '../knowledge/context'
import { Picker } from '../knowledge/Picker'
import { directDraft } from '../workshop/commission'
import { lessonOrder, practice, reflection, roomsFor, teaching, type Seat } from './lesson'

export type LessonLinks = {
  onPerson: (id: string) => void
  onProject: (room: string) => void
  onKnowledge?: (personId: string, room?: string) => void
  onInvite?: (id: string) => void
  onCompany?: (id?: string) => void
  onDelivery?: (room: string, item: string) => void
}
type Props = LessonLinks & { row: Delivery }

function useAction() {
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
    } finally {
      pending.current = null
      if (!controller.signal.aborted) {
        setBusy(false)
      }
    }
  }
  return { busy, run, problem }
}

async function confirmVersion(row: Delivery, signal: AbortSignal) {
  const rows = await updateDesk({ action: 'list' })
  signal.throwIfAborted()
  const found = rows.find((r) => r.id === row.id)
  if (
    !found ||
    found.person !== row.person ||
    found.room !== row.room ||
    found.operation !== row.operation ||
    found.adopted !== row.adopted ||
    found.filename !== row.filename
  ) {
    throw new Error('作品或采用情况刚有变化，请重新核对这一版。')
  }
}

function draftReady() {
  toast.success('已放入原生草稿。核对收件人和内容后再发送。')
}

function TryOut({
  seat,
  company,
  row,
  onProject,
  onDelivery,
  onKnowledge
}: Props & { company: Company; seat: Seat }) {
  const [subject, setSubject] = useState('')
  const [method, setMethod] = useState('')
  const [source, setSource] = useState<KnowledgeContext>()
  const { run, busy, problem } = useAction()
  const learner = company.bots.find((b) => b.id === seat.personId)
  const available = !!learner && !learner.paused && !seat.archived
  async function read(signal: AbortSignal) {
    const context = await getKnowledgeContext({
      personId: seat.personId,
      projectId: seat.group.id,
      taskId: seat.threadId,
      intent: subject.trim() || method.trim(),
      audience: 'project',
      signal
    })
    signal.throwIfAborted()
    return context
  }
  async function write(signal: AbortSignal) {
    await confirmVersion(row, signal)
    if (source?.text && (await read(signal)).text !== source.text) {
      setSource(undefined)
      throw new Error('新项目的资料刚有变化。请重新取用核对。')
    }
    const body = practice(row, seat, subject, method, source?.text ?? '')
    await prepareGroupDraft(lessonOrder(company, seat, body), signal)
    signal.throwIfAborted()
    draftReady()
    onProject(seat.roomId)
  }
  return (
    <div className="space-y-2">
      <Replies row={row} seat={seat} onProject={onProject} onDelivery={onDelivery} />
      {available ? (
        <>
          <Input
            value={subject}
            maxLength={500}
            disabled={busy}
            className="h-8 text-xs"
            aria-label="新项目试什么"
            placeholder="新项目试什么？可以留到群里再补"
            onChange={(e) => {
              setSubject(e.target.value)
              setSource(undefined)
            }}
          />
          <Textarea
            value={method}
            maxLength={2000}
            disabled={busy}
            rows={3}
            aria-label="可分享的做法与边界"
            placeholder="只写能分享的做法和边界，或取用新项目的原库资料。"
            onChange={(e) => {
              setMethod(e.target.value)
              setSource(undefined)
            }}
          />
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => void run(async (signal) => setSource(await read(signal)))}
            >
              <GameArt name="book" size={16} />
              取新项目资料
            </Button>
            {onKnowledge && (
              <Button
                size="xs"
                variant="ghost"
                disabled={busy}
                onClick={() => onKnowledge(seat.personId, seat.roomId)}
              >
                管来源
              </Button>
            )}
          </div>
          {source && (
            <div className="rounded-lg bg-muted p-2">
              {source.text ? (
                <>
                  <strong>随草稿附上 · {source.references.length} 条</strong>
                  <Button
                    size="xs"
                    variant="link"
                    disabled={busy}
                    onClick={() => setSource(undefined)}
                  >
                    撤下
                  </Button>
                  <References source={source} />
                </>
              ) : (
                '没查到可用资料。可以手填通用做法。'
              )}
              {source.unavailable > 0 && <p>有来源暂时不可用。</p>}
            </div>
          )}
          <p className="text-muted-foreground">
            原稿留在原项目。请对方只拿新项目的副本试，回报省了哪一步、哪里行不通。
          </p>
          <Button
            size="sm"
            className="ga-button"
            disabled={busy || !(method.trim() || source?.text)}
            onClick={() => void run(write)}
          >
            <GameArt name="chat" size={18} />
            {busy ? '核对中…' : '填进新群草稿'}
          </Button>
        </>
      ) : (
        <p className="text-muted-foreground">
          {seat.archived ? '项目已归档，可以查看原回帖。' : '这位同事暂停中。'}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-destructive break-all">
          {problem}
        </p>
      )}
    </div>
  )
}

export function Teaching(props: Props) {
  const { row, onPerson, onProject, onKnowledge, onInvite } = props
  const company = useCompany()
  const { directory, groups, bots, people } = company
  const [student, choose] = useState('')
  const [target, pick] = useState('')
  const { run, busy, problem } = useAction()
  const author = bots.find((b) => b.id === row.person)
  const owner = people.find((p) => p.id === row.person)
  const original = findBotGroupRoom(groups, row.room)?.group
  const home =
    original && roomsFor([original], directory, row.person).find((r) => r.roomId === row.room)
  const ready = company.state === 'ready' && !company.problem && company.groupsLoaded
  const mentor = ready && author && !author.paused && owner?.seated
  const learners = people.filter((p) => p.id !== row.person)
  const other = learners.find((p) => p.id === student)
  const rooms = original && other ? roomsFor(groups, directory, other.id, original) : []
  const selected = rooms.find((r) => r.roomId === target)
  async function ask(signal: AbortSignal) {
    if (!author || !mentor) {
      return
    }
    await confirmVersion(row, signal)
    await directDraft(author, reflection(row), signal)
    signal.throwIfAborted()
    draftReady()
    onPerson(row.person)
  }
  async function explain(signal: AbortSignal) {
    if (!home || !mentor) {
      return
    }
    await confirmVersion(row, signal)
    const [reference] = await handoffCopies(home.roomId, [row])
    signal.throwIfAborted()
    await prepareGroupDraft(lessonOrder(company, home, teaching(row, home, reference)), signal)
    signal.throwIfAborted()
    draftReady()
    onProject(home.roomId)
  }
  return (
    <section className="w-full min-w-0 space-y-2 border-t pt-2 text-xs" aria-label="教这一招">
      <div className="flex flex-wrap items-center gap-1">
        <GameArt name="book" size={22} />
        <strong>请本人讲做法</strong>
        {onKnowledge && ready && home && (
          <Button
            variant="link"
            size="xs"
            disabled={busy}
            onClick={() => onKnowledge(row.person, row.room)}
          >
            去原库写回
          </Button>
        )}
      </div>
      <p className="text-muted-foreground">
        偏好只和本人聊。讲做法时会在原话题引用这份留版，先问本人愿不愿意教。
      </p>
      <div className="flex flex-wrap gap-1">
        <Button
          size="xs"
          variant="outline"
          disabled={busy || !mentor}
          onClick={() => void run(ask)}
        >
          单聊草稿 · 问偏好
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={busy || !mentor || !home || home.archived}
          onClick={() => void run(explain)}
        >
          原群草稿 · 讲做法
        </Button>
      </div>
      {problem && (
        <p role="alert" className="break-all text-destructive">
          {problem}
        </p>
      )}
      {!ready ? (
        <p>
          {company.state === 'loading' || !company.groupsLoaded
            ? '正在核对在岗员工和原群。'
            : '暂时无法核对员工或原群，已停止准备草稿。'}
        </p>
      ) : (
        <>
          {home && <Replies key={home.roomId} {...props} seat={home} />}
          {(!home || home.archived || !mentor) && (
            <p className="text-muted-foreground">
              原群席位暂停、已交接或归档时，可以回原会话查看经历。
            </p>
          )}
          <div className="flex items-center gap-1 pt-1">
            <GameArt name="people" size={22} />
            <strong>带新人 · 换个项目试</strong>
          </div>
          {!learners.length ? (
            <p>
              还没有其他同事。
              {props.onCompany && (
                <Button size="xs" variant="link" onClick={() => props.onCompany?.()}>
                  请人入职
                </Button>
              )}
            </p>
          ) : original ? (
            <>
              <Picker
                label="谁来试"
                value={other?.id ?? ''}
                change={(v) => {
                  choose(v)
                  pick('')
                }}
                choices={learners.map((p) => ({
                  id: p.id,
                  name: [
                    p.name,
                    p.department,
                    p.profile.employment === 'temporary' ? '临时' : '',
                    learners.some((q) => q.id !== p.id && q.name === p.name) ? p.id : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }))}
              />
              {other && rooms.length > 0 && (
                <Picker
                  label="在哪个群或话题试"
                  value={selected?.roomId ?? ''}
                  change={pick}
                  choices={rooms.map((r) => ({
                    id: r.roomId,
                    name: [
                      r.name,
                      r.archived ? '已归档' : '',
                      rooms.some(
                        (otherRoom) => otherRoom.roomId !== r.roomId && otherRoom.name === r.name
                      )
                        ? r.roomId
                        : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }))}
                />
              )}
              {other && !rooms.some((r) => !r.archived) && (
                <p>
                  这位同事还没有别的在办群。
                  {onInvite && (
                    <Button variant="link" size="xs" onClick={() => onInvite(other.id)}>
                      邀入项目
                    </Button>
                  )}
                </p>
              )}
              {selected && (
                <TryOut
                  key={JSON.stringify([selected.roomId, selected.personId])}
                  {...props}
                  company={company}
                  seat={selected}
                />
              )}
            </>
          ) : (
            <p>原项目暂时找不到，无法核对跨项目试用。</p>
          )}
          <p className="text-muted-foreground">
            只准备草稿，核对后由你发送。回到这里选同一位同事和项目就能查回执。
          </p>
        </>
      )}
    </section>
  )
}
