import { Archive, Users } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { changeSeat, isReleased, type Project } from '../../../../../shared/yang-company/directory'
import { localProjectLink } from '../chat/room-sources'
import { managerFor } from '../../../../../shared/yang-company/dispatch'
import { box, Choice, explain, Field, heading, hint, Problem, row } from './elements'
import { TemporaryInvite } from './temporary-invite'
import type { ProjectProps } from './project-page'
import type { Company } from './roster'

type BindingProps = Pick<ProjectProps, 'catalog' | 'company' | 'setups'> & {
  room: BotGroup
  form: Project
  change: (part: Partial<Project>) => void
  labels: [string, string][]
  onBind: () => void
  disabled: boolean
}

export function ProjectBinding({
  form,
  room,
  change,
  company,
  catalog,
  setups,
  labels,
  onBind,
  disabled
}: BindingProps) {
  const manager = managerFor(
    company.directory,
    company.bots.filter((bot) => room.members.some((m) => m.botId === bot.id))
  )
  const native = room.replyMode.kind === 'bot' ? room.replyMode.botId : null
  const present = company.directory.projects.find((p) => p.groupId === room.id)
  const prior =
    present && (localProjectLink(present, setups)?.binding.projectId ?? present.projectId)
  const found =
    catalog.some((p) => p.id === form.projectId) &&
    (!form.projectSource || !!localProjectLink(form, setups))
  const missing = !!form.projectId && !found
  const disconnected: [string, string][] = missing
    ? [['disconnected', '原项目已断开，保留关联']]
    : []
  const managed = form.kind === 'general' || form.kind === 'maintenance'
  const invalid = managed && (!manager || manager.id !== form.leadId)
  return (
    <section className={box}>
      <h4 className={heading}>项目与原群</h4>
      <div className="grid gap-3 @lg:grid-cols-2">
        <Field label="项目门牌">
          <Input
            value={form.title ?? ''}
            placeholder={room.name}
            maxLength={48}
            onChange={(e) => change({ title: e.target.value || undefined })}
          />
        </Field>
        <Choice
          label="关联本机项目"
          value={missing ? 'disconnected' : (form.projectId ?? '-')}
          onChange={(v) => {
            if (v === 'disconnected') {
              return
            }
            const projectId = v === '-' ? undefined : v
            change(
              localProjectLink({ projectId }, setups)?.binding ?? {
                projectId,
                projectSource: undefined
              }
            )
          }}
          options={[
            ['-', '不关联代码或文件夹项目'],
            ...disconnected,
            ...catalog.map((p): [string, string] => [p.id, p.displayName])
          ]}
        />
        <Choice
          label="群用途"
          value={form.kind ?? 'project'}
          options={[
            ['project', '项目群'],
            ['general', '综合群'],
            ['maintenance', '工务群']
          ]}
          onChange={(v) =>
            change({
              kind: v === 'general' || v === 'maintenance' ? v : 'project',
              leadId: v === 'project' ? form.leadId : (manager?.id ?? null)
            })
          }
        />
        {managed ? (
          <div className="space-y-1">
            <p className={hint}>总经理统筹</p>
            <div>{manager?.name ?? '请在原群安排一位总经理'}</div>
            {manager && invalid && (
              <Button size="xs" variant="outline" onClick={() => change({ leadId: manager.id })}>
                改由总经理牵头
              </Button>
            )}
          </div>
        ) : (
          <Choice
            label="交付主责"
            options={[['-', '选择一位主责'], ...labels]}
            value={labels.some(([id]) => id === form.leadId) ? form.leadId! : '-'}
            onChange={(v) => change({ leadId: v === '-' ? null : v })}
          />
        )}
      </div>
      <p className={hint}>
        绑定后，未点名的消息由牵头人接收，指定同事时优先找本人。原会话和文件权限不变。
      </p>
      {form.projectSource && (
        <p className={`${hint} break-all`}>
          {missing ? '原登记目录' : '本机目录'} · {form.projectSource.path}
        </p>
      )}
      {prior && prior !== form.projectId && (
        <p className={hint}>原群历史会保留。不同客户请另建群，避免互相看见资料。</p>
      )}
      <div className={row}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || invalid || !form.leadId}
          onClick={onBind}
        >
          {present ? '更新绑定和主责' : '绑定项目与主责'}
        </Button>
        <span className={hint}>
          当前默认 ·{' '}
          {native
            ? (company.bots.find((b) => b.id === native)?.name ?? '待核对')
            : room.replyMode.kind === 'all'
              ? '全员'
              : '仅点名'}
        </span>
      </div>
    </section>
  )
}

export function TemporarySeats({
  company,
  room,
  form,
  disabled,
  save,
  showPerson
}: Pick<ProjectProps, 'company' | 'showPerson'> & {
  room: BotGroup
  form: Project
  disabled: boolean
  save: (next: Project) => void
}) {
  const [draft, setDraft] = useState({ id: '', slot: '', text: '' })
  const [error, setError] = useState<string | null>(null)
  const staff = company.people.filter(
    (p) =>
      room.members.some((m) => m.botId === p.id) &&
      (p.profile.employment === 'temporary' || isReleased(form, room, p.id))
  )
  if (!staff.length && !form.released?.length) {
    return null
  }
  const person = staff.find((p) => p.id === draft.id) ?? staff[0]
  const session = room.members.find((m) => m.botId === person?.id)?.sessionId
  // A catalog refresh can reorder the list or replace a member's session while typing.
  const slot = JSON.stringify([room.id, person?.id, session])
  const handover = draft.slot === slot ? draft.text : ''
  const out = person && isReleased(form, room, person.id)
  const lead =
    person &&
    (person.id === form.leadId ||
      (room.replyMode.kind === 'bot' && room.replyMode.botId === person.id))
  const change = () => {
    if (!person) {
      return
    }
    try {
      const next = changeSeat(form, room, person.profile, out ? null : handover, Date.now())
      setError(null)
      save(next)
      if (out) {
        setDraft({ id: person.id, slot: '', text: '' })
      }
    } catch (err) {
      setError(explain(err))
    }
  }
  return (
    <section className={box}>
      <h4 className={heading}>临时小精灵 · 工位交接</h4>
      {person && !form.archivedAt && (
        <>
          <Choice
            label="临时工位"
            value={person.id}
            onChange={(id) => {
              setDraft({ id, slot: '', text: '' })
              setError(null)
            }}
            options={staff.map((p) => [p.id, `${p.name} · ${p.nativeName}`])}
          />
          <p className={hint}>
            {lead
              ? '牵头人先交接主责，或结项时归档。'
              : '每个话题都有独立会话。收回本群工位保留原群成员、私聊和交付，其他项目不受影响。'}
          </p>
          {!out && !lead && (
            <Field label="临时席交接">
              <Textarea
                maxLength={800}
                rows={2}
                value={handover}
                onChange={(e) => setDraft({ id: person.id, slot, text: e.target.value })}
                placeholder="交付位置、接手人和下一步"
              />
            </Field>
          )}
          <div className={row}>
            <Button variant="outline" size="sm" onClick={() => showPerson(person.id)}>
              工牌与转正
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled || (!out && (lead || !handover.trim()))}
              onClick={change}
            >
              {out ? '恢复本群工位' : '保存交接并收回工位'}
            </Button>
          </div>
        </>
      )}
      <Problem message={error} />
      {form.released?.map((seat) => (
        <p className={hint} key={seat.sessionId + seat.at}>
          {company.people.find((p) => p.id === seat.botId)?.name ?? '原同事'} ·{' '}
          {new Date(seat.at).toLocaleDateString('zh-CN')} · {seat.handover}
          {seat.restoredAt ? ' · 已恢复' : ''}
        </p>
      ))}
    </section>
  )
}
export function ProjectTeam({
  room,
  company,
  form,
  labels,
  showPerson,
  ready,
  busy,
  pending,
  onDirectory,
  edit
}: Pick<BindingProps, 'room' | 'company' | 'form' | 'labels'> &
  Pick<ProjectProps, 'showPerson'> & {
    ready: boolean
    busy: boolean
    pending: boolean
    onDirectory: (directory: Company['directory']) => void
    edit: () => void
  }) {
  const archived = Boolean(form.archivedAt)
  const names = new Map(company.people.map((p) => [p.id, p]))
  return (
    <section className={box}>
      <div className={row}>
        <h4 className={heading}>
          项目团队 · {room.members.length + (room.remoteMembers?.length ?? 0)} 人
        </h4>
        {!archived && (
          <Button variant="outline" size="xs" disabled={!ready || busy || pending} onClick={edit}>
            <Users /> 调整成员与群名
          </Button>
        )}
      </div>
      <div className={row}>
        {labels.map(([id, label]) => (
          <Button
            size="xs"
            variant="secondary"
            className="max-w-full"
            key={id}
            onClick={() => showPerson(id)}
          >
            <span className="truncate">
              {label}
              {names.get(id)?.profile.employment === 'temporary' ? ' · 临时' : ''}
              {isReleased(form, room, id) ? ' · 已交接' : ''}
            </span>
          </Button>
        ))}
        {room.remoteMembers?.map((r) => (
          <span key={`${r.environmentId}/${r.botId}`} className={hint}>
            {r.name} · {r.computer}
          </span>
        ))}
      </div>
      {!archived && !room.remoteMembers?.length && (
        <TemporaryInvite
          company={company}
          room={room}
          disabled={!ready || busy || pending}
          onDirectory={onDirectory}
        />
      )}
      {(!ready || busy) && !archived && (
        <p className={hint}>
          {busy ? '有在途工作或未结事项。' : '成员与事项尚未核实。'}
          人员调整与归档暂缓，仍可回群处理。
        </p>
      )}
      {!!room.remoteMembers?.length && (
        <p className={hint}>此群含外部主机成员，只核对本机事项。跨主机交接请在原群处理。</p>
      )}
    </section>
  )
}
export function ProjectNotes({
  form,
  change,
  canArchive,
  archive
}: Pick<BindingProps, 'form' | 'change'> & { canArchive: boolean; archive: () => void }) {
  return (
    <>
      <details className="space-y-3">
        <summary className="cursor-pointer text-xs font-medium">
          补充交期与验收要求{form.acceptance || form.due ? '（已填写，将随本单发出）' : '（选填）'}
        </summary>
        <Field label="验收要求">
          <Textarea
            rows={2}
            maxLength={800}
            value={form.acceptance}
            onChange={(e) => change({ acceptance: e.target.value })}
            placeholder="需要时再写交付条件"
          />
        </Field>
        <Field label="约定交期">
          <Input
            maxLength={80}
            value={form.due}
            onChange={(e) => change({ due: e.target.value })}
            placeholder="尚未商定可留空"
          />
        </Field>
      </details>
      <Field label="结项交接">
        <Textarea
          rows={2}
          maxLength={2000}
          value={form.handover}
          onChange={(e) => change({ handover: e.target.value })}
          placeholder="交付版本、决定与接手资料的位置"
        />
      </Field>
      <p className={hint}>归档只收起本机项目和空出的临时工位。保留原会话，群权限与自动化不变。</p>
      <Button
        size="sm"
        variant="outline"
        disabled={!canArchive || !form.handover.trim()}
        onClick={archive}
      >
        <Archive /> 保存交接并归档
      </Button>
    </>
  )
}
export function teamLabels(
  members: Company['bots'],
  names: Map<string, Company['people'][number]>
) {
  const labels = members.map((b): [string, string] => [
    b.id,
    Array.from(
      new Set([
        names.get(b.id)?.profile.alias,
        b.name,
        names.get(b.id)?.department ?? '待分配',
        b.paused ? '已暂停' : ''
      ])
    )
      .filter(Boolean)
      .join(' · ')
  ])
  return labels
}
