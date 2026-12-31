import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { header } from '../../../../../shared/yang-knowledge/context'
import { handoffCopies } from '../building/stations/editions'
import { confirmVersion, draftReady, prepareLessonDraft, useAction } from './lesson-actions'
import { useCompany, type Company } from '../company/roster'
import { References, Replies } from './LessonReceipts'
import { GameArt } from '../illustration'
import { getKnowledgeContext, type KnowledgeContext } from '../knowledge/context'
import { Picker } from '../knowledge/Picker'
import { directDraft } from '../workshop/commission'
import { lessonOrder, practice, reflection, roomsFor, teaching, type Seat } from './lesson'
import { useLessonRooms } from './use-lesson-rooms'
import { PendingLessons } from './PendingLessons'

export type LessonLinks = {
  onPerson: (id: string) => void
  onProject: (room: string) => void
  onKnowledge?: (personId: string, room?: string) => void
  onInvite?: (id: string) => void
  onCompany?: (id?: string) => void
  onDelivery?: (room: string, item: string) => void
}
type Props = LessonLinks & { row: Delivery }
const questionInput = { maxLength: 500, density: 'compact', className: 'h-8' } as const

function TryOut(props: Props & { company: Company; seat: Seat }) {
  const { seat, company, row, onProject, onDelivery, onKnowledge } = props
  const [subject, setSubject] = useState('')
  const [method, setMethod] = useState('')
  const [source, setSource] = useState<KnowledgeContext>()
  const [include, setInclude] = useState(true)
  const [only, choose] = useState<string>()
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
    const context = include ? await read(signal) : undefined
    if (include && only && !context?.text.split('\n').slice(1).includes(only)) {
      setSource(context)
      throw new Error('选定的做法已变化或不可用，请重新选择。没有改用其他引用。')
    }
    if (!only && source && context?.text !== source.text) {
      setSource(undefined)
      throw new Error('新项目的资料刚有变化。请重新取用核对。')
    }
    setSource(context)
    const single = include && !!only
    const excerpt = single ? `${header}\n${only}` : (context?.text ?? '')
    const body = practice(row, seat, subject, method, excerpt)
    await prepareLessonDraft(row, seat, lessonOrder(company, seat, body), signal, single)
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
            {...questionInput}
            disabled={busy}
            aria-label="新项目试什么"
            placeholder="新项目试什么？请在生成草稿前补充"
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
              aria-pressed={include}
              onClick={() => {
                setInclude(!include)
                setSource(undefined)
              }}
            >
              <GameArt name="book" size={16} />
              {include ? '按新项目偏好附引用 · 开' : '本次不附引用'}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={busy || !include}
              onClick={() => void run(async (signal) => setSource(await read(signal)))}
            >
              预览引用
            </Button>
            {onKnowledge && (
              <Button
                size="xs"
                variant="ghost"
                disabled={busy}
                onClick={() => onKnowledge(seat.personId, seat.roomId)}
              >
                管来源和自动引用
              </Button>
            )}
          </div>
          {include && only && (
            <div className="flex flex-wrap items-center gap-1">
              <strong>
                {!source
                  ? '已选一条，填入前会重新核对'
                  : source.text.split('\n').slice(1).includes(only)
                    ? '只附选定的一条'
                    : '原选择已不可用，请重新选择'}
              </strong>
              <Button size="xs" variant="link" disabled={busy} onClick={() => choose(undefined)}>
                恢复全部引用
              </Button>
            </div>
          )}
          {source && (
            <div className="rounded-lg bg-muted p-2">
              {source.text ? (
                <>
                  <strong>
                    {only ? '可选引用' : '随草稿附上'} · {source.references.length} 条
                  </strong>
                  <Button
                    size="xs"
                    variant="link"
                    disabled={busy}
                    onClick={() => {
                      setInclude(false)
                      setSource(undefined)
                    }}
                  >
                    撤下
                  </Button>
                  <References source={source} only={only} choose={busy ? undefined : choose} />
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
            surface="office"
            disabled={busy || !(method.trim() || source?.text || (include && subject.trim()))}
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
  const [question, setQuestion] = useState('')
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
  const learners = people
  const other = learners.find((p) => p.id === student)
  const rooms = useLessonRooms(company, original, other?.id)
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
    const [reference] = await handoffCopies(home.roomId, [row])
    signal.throwIfAborted()
    const order = lessonOrder(company, home, teaching(row, home, reference, question))
    await prepareLessonDraft(row, home, order, signal)
    signal.throwIfAborted()
    setQuestion('')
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
        在群里改写草稿会失去带教回执关联，请在这里补问。
      </p>
      {mentor && home && !home.archived && (
        <Input
          aria-label="原群补问"
          placeholder="原群补问（选填）"
          {...questionInput}
          value={question}
          disabled={busy}
          onChange={(e) => setQuestion(e.target.value)}
        />
      )}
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
      {ready && <PendingLessons key={row.id} row={row} company={company} onProject={onProject} />}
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
            <strong>自己再用或教同事 · 换个项目试</strong>
          </div>
          <p className="text-muted-foreground">
            {row.adopted == null ? '这份留版目前未采用。' : '采用留版不会把原稿写进知识库。'}
            下次项目交办按经办人和话题设置查找获准的方法。撤销采用不会撤销原库授权。
          </p>
          {!learners.length ? (
            <p>
              暂无在岗员工。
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
                    p.id === row.person ? '本人再用' : '',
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
