import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, MessageSquare, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { botGroupRoom, findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf, taskFor } from '../../../../../shared/yang-company/directory'
import { leadForGroup } from '../../../../../shared/yang-company/dispatch'
import { GameArt } from '../illustration'
import { postOrder } from '../company/native-group'
import { prepareGroupDraft } from '../company/project-draft'
import { useCompany } from '../company/roster'
import { useLifePreferences } from '../life/preferences'
import { officeOutfits } from '../growth/wardrobe'
import { useOfficeInbox } from '../chat/inbox-store'
import type { Destination, Navigate, Place } from './places'
import { RoomTile } from './Directory'
import { Attached, handoffCopies, type Clip } from './stations/editions'
import { Materials } from './stations/Materials'
import { Quality } from './stations/Quality'
import { Service } from './stations/Service'
import { Production } from './stations/Production'
import './stations/stations.css'

import { clearAfterHandoff, latestTopic, useDeskField } from './stations/draft'
import { desks } from './stations/tasks'

type Props = { place: Place; target: Destination; go: Navigate }

const stations: Partial<Record<string, typeof Service>> = {
  service: Service,
  quality: Quality,
  production: Production
}

export default function Worktable({ place, target, go }: Props) {
  const company = useCompany()
  const { groups, directory, people, bots } = company
  const preferences = useLifePreferences()
  const outfits = useMemo(
    () => officeOutfits(people, bots, preferences),
    [people, bots, preferences]
  )
  const { deliveries } = useOfficeInbox()
  const kind = target.subject === '画图' ? 'drawing' : place.key
  const task = desks[kind] ?? desks.common
  const Station = Object.hasOwn(stations, kind) ? stations[kind] : undefined
  const eligible = groups.filter((g) => !projectOf(directory, g).archivedAt)
  const station = JSON.stringify([place.id, kind, target.itemId])
  const [room, setRoom] = useState(() => {
    const preferred = target.projectId ?? place.projectId
    if (preferred) {
      return preferred
    }
    const last = latestTopic(station)
    if (last && findBotGroupRoom(eligible, last)) {
      return last
    }
    const recent = deliveries.find(
      (d) =>
        (d.id === target.itemId || (!target.itemId && place.seats.includes(d.person))) &&
        findBotGroupRoom(eligible, d.room)
    )
    return (
      recent?.room ??
      eligible.find((g) => g.members.some((m) => place.seats.includes(m.botId)))?.id ??
      ''
    )
  })
  const existing = findBotGroupRoom(eligible, room)
  const active = existing?.group
  const group = active && botGroupRoom(active, existing?.threadId)
  const base = active && projectOf(directory, active)
  const members = people.filter(
    (p) =>
      base &&
      active &&
      group &&
      group.members.some((m) => m.botId === p.id) &&
      !bots.find((b) => b.id === p.id)?.paused &&
      !isReleased(base, active, p.id) &&
      !isReleased(base, group, p.id)
  )
  const context = base && taskFor(base, room)
  const scope = { station, room }
  const [notes, save] = useDeskField(scope, 'notes', { text: '', tags: [], clips: [], files: [] })
  function edit(patch: Partial<typeof notes>) {
    save({ ...notes, ...patch })
    report('')
  }
  const fixed = base?.kind === 'general' || base?.kind === 'maintenance'
  const lead = base && leadForGroup(directory, members, base)
  const person =
    notes.lead && !fixed
      ? members.find((p) => p.id === notes.lead)
      : (members.find((p) => p.id === lead) ??
        (fixed
          ? undefined
          : (members.find((p) => p.id === target.personId) ??
            members.find((p) => place.seats.includes(p.id)))))
  const [busy, lock] = useState(false)
  const [error, report] = useState('')
  const activeRequest = useRef<AbortController | null>(null)
  useEffect(() => () => activeRequest.current?.abort(), [])
  const rows = active
    ? deliveries.filter((d) => d.room === room).sort((a, b) => b.recorded - a.recorded)
    : []
  const initial = rows.find((r) => r.id === target.itemId)?.id
  const ids = new Set([...notes.files, ...notes.clips.flatMap((c) => c.ids)])
  const refs = [...ids].flatMap((id) => rows.find((d) => d.id === id) ?? [])
  const stale =
    refs.length !== ids.size ||
    notes.clips.some((c) => c.actors?.some((id) => !members.some((m) => m.id === id)))
  const attach = (clip: Clip) => {
    if (notes.clips.some((c) => JSON.stringify(c) === JSON.stringify(clip))) {
      toast.info('这张签已经夹好了。')
      return
    }
    edit({ clips: [...notes.clips, clip] })
  }
  const cannotSend =
    !person || (!notes.text.trim() && !notes.clips.length && !refs.length) || stale || busy
  async function prepare(send: boolean) {
    if (!active || !base || !person || stale || activeRequest.current) {
      return
    }
    const controller = new AbortController()
    activeRequest.current = controller
    const clear = clearAfterHandoff(scope)
    lock(true)
    report('')
    try {
      const copies = await handoffCopies(room, refs)
      controller.signal.throwIfAborted()
      const evidence = notes.clips
        .map((c) =>
          [
            c.title,
            c.body,
            ...c.ids.map((id) => `见附件 ${refs.findIndex((r) => r.id === id) + 1}`)
          ].join('\n')
        )
        .join('\n\n')
      const brief = [
        notes.text.trim(),
        notes.tags.length ? `关注 ${notes.tags.join('、')}` : '',
        evidence.replaceAll('@', '＠'),
        copies.join('\n'),
        refs.length ? '请读取所附留版，按这版复核。修改另存新稿，勿覆盖留版。' : '',
        task.result
      ]
        .filter(Boolean)
        .join('\n')
      const deliver = send ? postOrder : prepareGroupDraft
      await deliver(
        {
          directory,
          room: active,
          threadId: existing?.threadId,
          project: { ...base, ...context, leadId: person.id, brief },
          kind: 'work',
          expectedLeadId: person.id,
          peer: null
        },
        controller.signal
      )
      clear()
      if (!controller.signal.aborted) {
        toast.success(
          send ? `已交给${person.name}，回原话题看进度。` : '已放进原话题草稿，可以继续加附件。'
        )
        go('group', { projectId: room })
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        report(e instanceof Error ? e.message : '这次没能交接，请查看原话题。')
      }
    }
    activeRequest.current = null
    if (!controller.signal.aborted) {
      lock(false)
    }
  }
  return (
    <div className="scrollbar-sleek min-h-0 min-w-0 flex-1 overflow-y-auto p-3">
      <fieldset className="ys-station mx-auto min-w-0 max-w-4xl space-y-3" disabled={busy}>
        <header className="flex items-center gap-3">
          <RoomTile room={kind} />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">{task.title}</h3>
            <p className="truncate text-xs text-muted-foreground" title={context?.brief}>
              {context?.brief || '直接交办，或先把要求和指定留版带进原话题。'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => go('projects')}>
            组队
            <ChevronRight />
          </Button>
        </header>
        <div className="ys-row">
          <select
            className="yo-select min-w-0 flex-1"
            aria-label="经办话题"
            value={room}
            onChange={(e) => {
              setRoom(e.target.value)
              report('')
            }}
          >
            <option value="">选一个项目群或话题</option>
            {room && !active && <option value={room}>原话题不可用，请重选</option>}
            {eligible.flatMap((g) => [
              <option key={g.id} value={g.id}>
                {g.name}
              </option>,
              ...(g.threads ?? []).map((t, i) => (
                <option key={t.id} value={t.id}>
                  {g.name} · {t.title || `话题 ${i + 1}`}
                </option>
              ))
            ])}
          </select>
          <select
            className="yo-select min-w-0"
            aria-label="交给同事"
            disabled={fixed}
            value={person?.id ?? ''}
            onChange={(e) => edit({ lead: e.target.value })}
          >
            <option value="">{fixed ? '需在岗总经理' : '选牵头人'}</option>
            {members.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        {Station ? (
          <Station
            key={room}
            scope={scope}
            rows={rows}
            members={members}
            outfits={outfits}
            initial={initial}
            clips={notes.clips}
            attach={attach}
          />
        ) : active ? (
          <Materials
            key={room}
            rows={rows}
            files={notes.files}
            change={(files) => edit({ files })}
          />
        ) : null}
        <Attached
          clips={notes.clips}
          rows={rows}
          remove={(i) => edit({ clips: notes.clips.filter((_, n) => n !== i) })}
        />
        <Textarea
          value={notes.text}
          aria-label={task.question}
          placeholder={task.question}
          maxLength={850}
          onChange={(e) => edit({ text: e.target.value })}
          rows={Station ? 2 : 4}
        />
        <div className="ys-row">
          {task.parts.map((t) => {
            const selected = notes.tags.includes(t)
            return (
              <Button
                size="xs"
                variant={selected ? 'secondary' : 'outline'}
                aria-pressed={selected}
                key={t}
                onClick={() =>
                  edit({ tags: selected ? notes.tags.filter((v) => v !== t) : [...notes.tags, t] })
                }
              >
                {selected ? <Check /> : <Pencil />}
                {t}
              </Button>
            )
          })}
        </div>
        {stale || error ? (
          <p role="alert" className="text-sm text-destructive">
            {stale ? '对应留版或同事有变化，请撤下受影响的夹签后重新核对。' : error}
          </p>
        ) : null}
        <div className="ys-row">
          <Button disabled={cannotSend} onClick={() => void prepare(true)}>
            <GameArt name="send" size={22} />
            {busy ? '交接中…' : person ? `交给${person.name}` : '直接交办'}
          </Button>
          <Button variant="outline" disabled={cannotSend} onClick={() => void prepare(false)}>
            <GameArt name="pen" size={20} />
            带入群草稿
          </Button>
          <Button
            variant="outline"
            onClick={() => go('group', active ? { projectId: room } : undefined)}
          >
            <MessageSquare />
            {active ? '去原话题' : '去群聊'}
          </Button>
          {person && (
            <Button variant="ghost" onClick={() => go('call', { personId: person.id })}>
              单聊{person.name}
            </Button>
          )}
        </div>
        {Station && (
          <p className="text-xs text-muted-foreground">
            {active
              ? '离开这张桌子再回来，填过的内容还在。交接时只带夹好的签和选中的留版。'
              : '请先选话题，按原群成员排位、取稿和留签。'}
          </p>
        )}
      </fieldset>
    </div>
  )
}
