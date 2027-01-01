import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { LazyBotGroupMembersDialog } from '@/components/bots/lazy-bot-dialogs'
import { botGroupMemberBots } from '../../../../../shared/bots/bot-sidebar-entries'
import { ellipsizeCodeUnits } from '../../../../../shared/text/surrogate-safe-text-slice'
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
import { ManagerDispatch } from '../works/ManagerDispatch'
import { PastWorkOrder } from '../works/WorkHistory'
import { WorkCard } from '../works/WorkActions'
import { submitWorksRequest, useWorkOrders } from '../works/store'
import { workStatusLabel } from '../works/model'
import { sendRequest } from '../works/orders'
import { SeatRequests } from '../works/SeatRequests'
import { orderTitle, staffLabel } from '../works/identity'
import { reportScreen, runningBuild } from '../works/runtime'
import { toolRequest } from '../works/tool-link'
import type { WorkshopRequest } from '../workshop/improvement'

type OrderLink = Pick<CompanyEntry, 'workOrderId' | 'workOrderRevision'>

export function Maintenance({
  company,
  source,
  inspect,
  hire,
  onProject
}: Pick<ProjectProps, 'company' | 'inspect' | 'onProject'> & {
  source?: CompanyEntry & { tool?: WorkshopRequest }
  hire: () => void
}) {
  const { directory, bots, groups, people } = company
  const orders = useWorkOrders()
  const [link, setLink] = useState<OrderLink>(source ?? {})
  const { workOrderId: selected, workOrderRevision: revision } = link
  const select = (workOrderId?: string) => setLink({ workOrderId })
  const selectedOrder = orders.find((o) => o.id === selected)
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
  const affected = staffLabel(company, personId)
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
  const tool = kind === 'repair' && source?.tool?.personId === personId ? source.tool : undefined
  async function makeOrder(signal: AbortSignal) {
    const link = tool && toolRequest(company, tool, subject.trim() || issue)
    const site = subject.trim() === source?.subject ? source.repairSite : undefined
    const reportedScreen = link ? undefined : reportScreen()
    const reportedBuild = link ? undefined : await runningBuild()
    signal.throwIfAborted()
    const request = submitWorksRequest({
      target: {
        ...(link?.target ?? {
          kind: 'software',
          ...site,
          id:
            site?.instanceId ||
            (!source?.repairSite && source?.subject) ||
            subject.trim() ||
            'maintenance',
          label: subject.trim() || issue,
          botId: person?.id,
          projectId: threadId ?? destination?.room.id
        }),
        groupId: destination?.room.id,
        threadId
      },
      source:
        link?.source && (threadId ?? destination?.room.id) === tool?.room ? link.source : undefined,
      reportedBuild,
      reportedScreen,
      description: brief,
      intent: kind === 'structure' ? 'structure' : 'repair'
    })
    select(request.id)
    return request
  }
  async function submit(draft: 'local' | 'group' | 'send' = 'send') {
    if (
      current.current ||
      (!destination && draft !== 'local') ||
      !description.trim() ||
      missing ||
      unavailable ||
      posted === brief
    ) {
      return
    }
    const controller = new AbortController()
    current.current = controller
    setPending(true)
    setError(null)
    async function execute() {
      if (draft === 'local') {
        await makeOrder(controller.signal)
        return
      }
      if (!destination) {
        return
      }
      const { room, meta, manager } = destination
      if (draft === 'send' && kind !== 'conflict') {
        const request = await makeOrder(controller.signal)
        if (request.posted) {
          return
        }
        const seat = (room.threads?.find((t) => t.id === threadId) ?? room).members.find(
          (m) => m.botId === manager.id
        )
        if (!seat) {
          throw new Error('总经理不在原话题，已保留工务单。')
        }
        await sendRequest(
          request,
          {
            group: room,
            threadId,
            botId: manager.id,
            sessionId: seat.sessionId,
            name: manager.name
          },
          company,
          [],
          controller.signal
        )
      } else {
        const project: Project = { ...meta, leadId: manager.id, brief, due: '', acceptance: '' }
        const order = { room, project, peer: null, kind, directory, threadId }
        const deliver = draft === 'group' ? prepareGroupDraft : postOrder
        await deliver(order, controller.signal)
      }
      if (!controller.signal.aborted) {
        if (draft === 'send') {
          setPosted(brief)
        }
        onProject(threadId ?? room.id)
      }
    }
    await execute()
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(explain(err))
        }
      })
      .finally(() => {
        current.current = null
        if (!controller.signal.aborted) {
          setPending(false)
        }
      })
  }
  // A group link addresses one edition. Never give an earlier post the new edition's actions.
  if (selectedOrder && revision !== undefined && selectedOrder.revision !== revision) {
    return (
      <PastWorkOrder
        order={selectedOrder}
        revision={revision}
        company={company}
        onCurrent={() => select(selectedOrder.id)}
      />
    )
  }
  return (
    <>
      {orders.length > 0 && (
        <Choice
          label="工务间 · 原单与进展"
          value={selectedOrder?.id ?? '-'}
          onChange={(id) => {
            select(id === '-' ? undefined : id)
            setError(null)
          }}
          options={[
            ['-', '新报修或安排工位'],
            ...orders.map((item): [string, string, string] => [
              item.id,
              [
                orderTitle(item, company),
                `第 ${item.revision} 版`,
                workStatusLabel(item.status, item)
              ]
                .filter(Boolean)
                .join(' · '),
              ellipsizeCodeUnits(item.description.trim().split('\n').at(-1) ?? '', 60)
            ])
          ]}
        />
      )}
      {selected && !selectedOrder && <Problem message="当前公司未找到这张原单，请核对来源。" />}
      {selectedOrder ? (
        <>
          <WorkCard
            key={`${selectedOrder.id}/${selectedOrder.revision}`}
            company={company}
            order={selectedOrder}
            onProject={onProject}
          />
          <Problem message={error} />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              select(undefined)
              setError(null)
            }}
          >
            新报修或安排工位
          </Button>
        </>
      ) : (
        <>
          <SeatRequests company={company} select={select} />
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
                    [staffLabel(company, p.id), p.department].filter(Boolean).join(' · ')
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
                  kind === 'conflict'
                    ? '说说两边需要什么，哪里冲突'
                    : '例如坐下后，头发被椅背挡住了'
                }
              />
            </Field>
            {context && <p className={hint}>随单带上 · {context}</p>}
            {kind !== 'conflict' && (
              <div className={row}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={unavailable || missing || !description.trim()}
                  onClick={() => void submit('local')}
                >
                  只存本机工单
                </Button>
                <span className={hint}>
                  {tool
                    ? '保留本人、原工具和工位，不发群。'
                    : '记录现象、当前版本和窗口大小，不发群。之后可补图和交办。'}
                </span>
              </div>
            )}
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
              <ManagerDispatch
                company={company}
                kind={kind}
                target={target}
                candidates={candidates}
                destination={destination}
                unavailable={unavailable}
                blocked={
                  unavailable || missing || !destination || !description.trim() || posted === brief
                }
                suggestion={description.includes(quoteLabel) ? '' : suggestion}
                withSuggestion={withSuggestion}
                setChosen={setChosen}
                setDescription={setDescription}
                submit={submit}
                create={() => setCreating(true)}
                inspect={inspect}
              />
            )}
            <Problem message={error} />
            {posted === brief && (
              <p className={hint} role="status">
                原群已收件，批准和处理结果以原群回复为准。
              </p>
            )}
          </fieldset>
        </>
      )}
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
