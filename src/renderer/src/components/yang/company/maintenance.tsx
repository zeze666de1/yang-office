import { useEffect, useRef, useState } from 'react'
import { Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { LazyBotGroupMembersDialog } from '@/components/bots/lazy-bot-dialogs'
import { botGroupMemberBots } from '../../../../../shared/bots/bot-sidebar-entries'
import {
  isManager,
  managerFor,
  type RequestKind
} from '../../../../../shared/yang-company/dispatch'
import { projectOf, type Project } from '../../../../../shared/yang-company/directory'
import { Choice, Field, Problem, box, explain, heading, hint, row } from './elements'
import { postOrder } from './native-group'
import { prepareGroupDraft } from './project-draft'
import type { CompanyEntry } from './index'
import type { ProjectProps } from './project-page'

export function Maintenance({
  company,
  source,
  inspect,
  hire,
  onProject
}: Pick<ProjectProps, 'company' | 'inspect' | 'onProject'> & {
  source?: CompanyEntry
  hire: () => void
}) {
  const { directory, bots, groups, people } = company
  const [kind, setKind] = useState<RequestKind>(
    source?.groupId && !source.subject && !source.personId ? 'conflict' : 'repair'
  )
  const [personId, setPerson] = useState(source?.personId ?? '-')
  const [subject, setSubject] = useState(source?.subject ?? '')
  const [drafts, setDrafts] = useState(() => new Map<string, string>())
  const [chosen, setChosen] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [posted, setPosted] = useState<string>()
  const [pending, setPending] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const managers = bots.filter((b) => isManager(directory, b) && !b.paused)
  const person = people.find((p) => p.id === personId)
  const original = groups.find(
    (g) => g.id === source?.groupId || g.threads?.some((t) => t.id === source?.groupId)
  )
  const candidates = groups.flatMap((room) => {
    const meta = projectOf(directory, room)
    const manager = managerFor(directory, botGroupMemberBots(room, bots))
    return !meta.archivedAt && !room.remoteMembers?.length && manager && !manager.paused
      ? [{ room, meta, manager }]
      : []
  })
  const defaultRoom =
    candidates.find((c) => c.room.id === original?.id) ??
    candidates.find((c) => c.meta.kind === (kind === 'conflict' ? 'general' : 'maintenance'))
  const target =
    chosen ?? defaultRoom?.room.id ?? (candidates.length === 1 ? candidates[0].room.id : '-')
  const destination = candidates.find((c) => c.room.id === target)
  const threadId =
    destination &&
    destination.room.id === original?.id &&
    original.threads?.some((t) => t.id === source?.groupId)
      ? source?.groupId
      : undefined
  // Keep edits to a proposed improvement with the exact room or topic that will receive them.
  const quoteLabel = '原群建议（供研判）'
  const suggestion = original && source?.suggestion ? `${quoteLabel}“${source.suggestion}”` : ''
  const draftKey = suggestion ? (threadId ?? target) : '-'
  const initial = source?.description ?? ''
  const description =
    drafts.get(draftKey) ??
    (suggestion && draftKey === source?.groupId ? `${suggestion}\n${initial}` : initial)
  const withSuggestion = [suggestion, description].filter(Boolean).join('\n')
  function setDescription(value: string) {
    setDrafts((previous) => new Map(previous).set(draftKey, value))
  }
  const affected =
    person && (person.profile.alias ? `${person.name}（${person.nativeName}）` : person.name)
  const context = [
    original && `来源群「${original.name}」`,
    affected && `相关同事「${affected}」`,
    subject.trim() && `位置或物件「${subject.trim()}」`
  ]
    .filter(Boolean)
    .join(' · ')
  const issue =
    kind === 'conflict' ? '协调资源' : kind === 'structure' ? '核实结构改造' : '工务报修'
  const brief = [issue, context, description.trim()].filter(Boolean).join('\n')
  const unavailable = company.state !== 'ready' || !!company.problem || !company.groupsLoaded
  const missing = personId !== '-' && !person
  async function submit(draft = false) {
    if (
      current.current ||
      !destination ||
      !description.trim() ||
      missing ||
      unavailable ||
      posted === brief
    ) {
      return
    }
    const { room, meta, manager } = destination
    const controller = new AbortController()
    current.current = controller
    setPending(true)
    setError(null)
    try {
      const project: Project = { ...meta, leadId: manager.id, brief, due: '', acceptance: '' }
      const order = { room, project, peer: null, kind, directory, threadId }
      const deliver = draft ? prepareGroupDraft : postOrder
      await deliver(order, controller.signal)
      if (!controller.signal.aborted) {
        if (!draft) {
          setPosted(brief)
        }
        onProject(threadId ?? room.id)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(explain(err))
      }
    }
    current.current = null
    if (!controller.signal.aborted) {
      setPending(false)
    }
  }
  return (
    <>
      <fieldset disabled={pending} className={box}>
        <h3 className={heading}>工务间 · 找总经理</h3>
        <p className={hint}>
          常规故障由总经理批准和安排。设计管画面和动作，工务管逻辑与施工，使用部门试用。实质改变底层架构才请你决定。
        </p>
        <div className="grid gap-3 @lg:grid-cols-2">
          <Choice
            label="需要什么帮助"
            value={kind}
            onChange={(v) => setKind(v === 'conflict' || v === 'structure' ? v : 'repair')}
            options={[
              ['repair', '报修或改进'],
              ['conflict', '协调资源冲突'],
              ['structure', '疑似涉及底层改造']
            ]}
          />
          <Choice
            label="相关同事"
            value={personId}
            onChange={setPerson}
            options={[
              ['-', '未指定'],
              ...people.map((p): [string, string] => [
                p.id,
                [p.profile.alias, p.nativeName, p.department].filter(Boolean).join(' · ')
              ])
            ]}
          />
        </div>
        <Field label="位置或物件">
          <Input
            value={subject}
            maxLength={120}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="例如设计部靠窗的椅子"
          />
        </Field>
        <Field label="发生了什么">
          <Textarea
            rows={3}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              kind === 'conflict' ? '说说两边需要什么，哪里冲突' : '例如坐下后，头发被椅背挡住了'
            }
          />
        </Field>
        {context && <p className={hint}>随单带上 · {context}</p>}
        {missing && <Problem message="原同事已不在本机名册，请重新选择。" />}
        {source?.groupId && !original && <p className={hint}>未找到来源群，未附原群资料。</p>}
        {!managers.length ? (
          <div className={row}>
            <span className={hint}>
              需要一位在岗的正式总经理。可用岗位样例，或将正式负责人的部门设为总经理。
            </span>
            <Button size="sm" variant="outline" onClick={hire}>
              去名册
            </Button>
          </div>
        ) : (
          <>
            <Choice
              label="发往总经理所在群"
              value={target}
              onChange={setChosen}
              options={[
                ['-', '选择一个群'],
                ...candidates.map(({ room, manager }): [string, string] => [
                  room.id,
                  `${room.name} · ${manager.name}`
                ])
              ]}
            />
            {destination && suggestion && !description.includes(quoteLabel) && (
              <div className="space-y-2 rounded-lg border p-2 text-xs leading-relaxed">
                <blockquote className="wrap-anywhere">{suggestion}</blockquote>
                <div className={row}>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={withSuggestion.length > 1000}
                    onClick={() => setDescription(withSuggestion)}
                  >
                    把这句填进工单
                  </Button>
                  <span className={hint}>
                    {withSuggestion.length > 1000
                      ? '工单放不下这句了，可以先精简上面的说明。'
                      : '只带这句，填入后还能改。'}
                  </span>
                </div>
              </div>
            )}
            {destination ? (
              <p className={hint}>
                本次只点名「{destination.manager.name}」。群内可见 ·{' '}
                {botGroupMemberBots(destination.room, bots)
                  .map((b) => b.name)
                  .join('、')}
                。不转发私聊或项目正文。
              </p>
            ) : (
              <p className={hint}>
                请选择含一位总经理的本机群。也可新建群，先选总经理，再选工务和使用部门。
              </p>
            )}
            {destination && (
              <p className={hint}>
                {kind === 'conflict'
                  ? '由总经理协调人手和工序，再把决定带回原经办人。'
                  : kind === 'structure'
                    ? '先由总经理核实影响与回退方案。确认要改底层架构时，相关施工暂停，等你决定。'
                    : '先请总经理决定是否批准。获批后由设计、工务分工，使用部门试用并回报。'}
              </p>
            )}
            <div className={row}>
              <Button
                size="sm"
                disabled={
                  unavailable || missing || !destination || !description.trim() || posted === brief
                }
                onClick={() => void submit()}
              >
                <Wrench />
                请总经理统筹
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  unavailable || missing || !destination || !description.trim() || posted === brief
                }
                onClick={() => void submit(true)}
              >
                保存工务草稿
              </Button>
              <p className={hint}>
                草稿只放进原群输入框，已有内容会保留。点「请总经理统筹」会直接发到所选群。
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={unavailable || bots.length < 2}
                onClick={() => setCreating(true)}
              >
                组建协调群
              </Button>
              {destination && (
                <Button size="sm" variant="ghost" onClick={() => inspect(destination.room.id)}>
                  看原群分工
                </Button>
              )}
            </div>
          </>
        )}
        <Problem message={error} />
        {posted === brief && (
          <p className={hint} role="status">
            原群已收件，批准和处理结果以原群回复为准。
          </p>
        )}
      </fieldset>
      {creating && (
        <LazyBotGroupMembersDialog
          availableBots={bots}
          onClose={() => setCreating(false)}
          onCreated={(g) => {
            setChosen(g.id)
            setError(
              managerFor(directory, botGroupMemberBots(g, bots))
                ? null
                : '已建群，请加入一位总经理后再报修。'
            )
          }}
        />
      )}
    </>
  )
}
