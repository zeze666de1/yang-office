import { useRoomSeats } from './use-room-seats'
import { useArchive } from './stations/Archive'
import { Suspense, useMemo, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { GameArt } from '../illustration'
import { Button } from '@/components/ui/button'
import { useOfficeInbox } from '../chat/inbox'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/use-growth'
import { useLifeMute } from '../life/preferences'
import PlayRoom, { type PlayItem, type PlayPerson } from '../play'
import { roomLayout } from '../rooms/catalog'
import { statusNames } from '../scene/floor'
import { useWorkshopItems, type WorkshopItem } from '../workshop/use-workshop'
import { useFacility } from '../workshop/use-facility'
import { type Navigate, type Place, onObject } from './places'
import { useBuilding } from './preferences'

import { imageFile, usePicture } from './use-picture'
import type { projectOnBoard } from './directors'

const DirectorJournal = lazy(() => import('./DirectorJournal'))

type Props = {
  place: Place
  people: OfficePerson[]
  company: Company
  growth: ReadonlyMap<string, Growth>
  paused: boolean
  personId?: string
  projectId?: string
  go: Navigate
  onAnswer: (id: string) => void
  onExit: () => void
  onRow: (id: string) => void
  board?: ReturnType<typeof projectOnBoard>
}

type ObjectProps = Props & { participants: string[] }
function ToolScene(props: ObjectProps) {
  const { items } = useWorkshopItems(props.personId, props.projectId)
  return <Scene {...props} gear={items} />
}
const noGear: WorkshopItem[] = []
function Scene({
  place,
  people,
  company,
  growth,
  paused,
  participants,
  personId,
  projectId,
  go,
  onAnswer,
  onExit,
  board,
  gear = noGear
}: ObjectProps & { gear?: WorkshopItem[] }) {
  const { requests, deliveries } = useOfficeInbox()
  const { quick, seen, opened } = useBuilding()
  const muted = useLifeMute()
  const isBoss = place.key === 'boss'
  const owner = place.parent && growth.get(place.seats[0])
  const [journal, browse] = useState<'board' | 'files' | 'frame'>()
  const facility = useFacility(place, participants, projectId, gear, deliveries, company)
  const isTools = ['equipment', 'wiring', 'discovery'].includes(place.key)
  const staff = useMemo(() => {
    const list: PlayPerson[] = []
    for (const id of participants) {
      const p = people.find((p) => p.id === id)
      if (!p) {
        continue
      }
      const g = growth.get(id)
      const r = requests.find((q) => q.botId === id)
      const letter = r?.id ?? p.followUpId
      const fresh = deliveries.find(
        (d) => d.person === id && d.recorded > seen && !opened.includes(d.id)
      )
      const bubble = letter
        ? r?.kind === 'approval'
          ? '这儿想请你确认'
          : r
            ? '有个问题想问你'
            : '群里那件事，等你拿个主意'
        : (p.bubble ?? (fresh ? `交件 · ${fresh.filename}` : undefined))
      const state = p.status && statusNames[p.status]
      list.push({
        ...p,
        avatar: g?.avatar,
        uniform: g?.uniform,
        accessory: g?.accessory,
        fairy: g?.temporary,
        mood: g?.mood,
        bubble,
        visitor: isBoss,
        handoff: letter
          ? { kind: 'request', id: letter }
          : fresh
            ? { kind: 'delivery', id: fresh.id }
            : undefined,
        collaboration: board?.working ? board.id : place.projectId,
        activity: state || undefined,
        aside: muted(id) ? '' : g?.aside,
        equipment: g?.interests[0]
      })
    }
    return list
  }, [
    participants,
    people,
    growth,
    requests,
    deliveries,
    seen,
    opened,
    muted,
    isBoss,
    board,
    place.projectId
  ])
  const project = company.groups.find((g) => g.id === place.projectId)
  const rows = deliveries.filter((d) =>
    project
      ? d.room === project.id || project.threads?.some((t) => t.id === d.room)
      : place.departmentId
        ? place.seats.includes(d.person)
        : true
  )
  const archive = useArchive(place.key === 'knowledge', company, personId, projectId, rows, go)
  const wall =
    (owner?.keepsake && rows.find((d) => d.id === owner.keepsake?.id)) ??
    rows.find((d) => d.adopted && imageFile.test(d.filename)) ??
    rows.find((d) => d.adopted)
  const display =
    !!wall &&
    (!!owner || ['boss', 'drawing', 'design', 'delivery', 'project', 'common'].includes(place.key))
  const picture = usePicture(display ? wall : undefined)
  const actions = roomLayout(place.key).interactions
  const station =
    place.key === 'wiring' ? 'wiring' : place.key === 'discovery' ? 'discovery' : 'gear'
  const equipped =
    (station === 'discovery' ? gear.find((t) => t.station === station && t.report) : undefined) ??
    gear.find((t) => t.station === station && t.adopted) ??
    gear.find((t) => t.station === station && t.called) ??
    gear.find((t) => t.station === station)
  const files = rows.filter((d) => !d.adopted)
  const items = useMemo(() => {
    const objects: PlayItem[] = []
    if (display && wall) {
      objects.push({
        kind: 'art',
        id: `wall/${wall.id}`,
        label: wall.filename,
        image: picture?.url,
        anchor: actions.find((a) =>
          ['frame', 'display', 'easel', 'lightbox', 'model'].includes(a.id)
        )?.id
      })
    }
    if (isBoss && requests.length > 0) {
      objects.push({
        kind: 'mail',
        id: 'letters',
        anchor: 'mail',
        label: '有事等你',
        count: requests.length
      })
    }
    if (facility) {
      objects.push(facility.item)
    }
    if (isTools && equipped && equipped.id !== facility?.target.itemId) {
      objects.push({
        id: `tool/${equipped.id}`,
        kind: 'tool',
        label: equipped.title,
        anchor: actions[0]?.id
      })
    }
    if (
      files[0] &&
      (owner ||
        ['delivery', 'service', 'quality', 'production', 'finance', 'manager'].includes(place.key))
    ) {
      objects.push({
        id: `file/${files[0].id}`,
        kind: 'file',
        label: files[0].filename,
        count: files.length,
        anchor: actions.find((a) =>
          ['version', 'receipt', 'cart', 'samples', 'lens', 'flags', 'files'].includes(a.id)
        )?.id
      })
    }
    objects.push(...archive.items)
    if (board) {
      objects.push({
        kind: 'project',
        id: `site/${board.id}`,
        label: board.working ? `正在忙 · ${board.name}` : board.name,
        anchor: 'board'
      })
    }
    if (place.key === 'project' || place.key === 'manager') {
      const group = project ?? company.groups[0]
      if (group) {
        objects.push({
          kind: 'project',
          id: `site/${group.id}`,
          label: group.name,
          anchor: actions[0]?.id
        })
      }
    }
    return objects
  }, [
    wall,
    display,
    picture,
    actions,
    isBoss,
    owner,
    board,
    requests.length,
    isTools,
    facility,
    equipped,
    place.key,
    files,
    archive.items,
    project,
    company.groups
  ])
  function handle(id: string) {
    if (owner && (id === 'board' || id === 'files' || id === 'frame')) {
      return browse(id)
    }
    if (archive.open(id)) {
      return
    }
    if (facility && id === facility.item.id) {
      return go(facility.station, facility.target)
    }
    if (id === 'letters') {
      return go('letters')
    }
    if (id.startsWith('file/') || id.startsWith('wall/')) {
      const d = rows.find((r) => r.id === id.slice(5))
      if (d) {
        return go('gallery', { itemId: d.id, projectId: d.room })
      }
    }
    if (id.startsWith('site/')) {
      return go('group', { projectId: id.slice(5) })
    }
    if (id.startsWith('tool/')) {
      return go(station, { personId, projectId, itemId: id.slice(5) })
    }
    go(onObject(place, id), {
      personId,
      projectId,
      subject: actions.find((a) => a.id === id)?.label
    })
  }
  function talk(id: string) {
    go('call', { personId: id })
  }
  function bubble(id: string) {
    const letter =
      requests.find((r) => r.botId === id)?.id ?? people.find((p) => p.id === id)?.followUpId
    if (letter) {
      return onAnswer(letter)
    }
    const file = deliveries.find(
      (d) => d.person === id && d.recorded > seen && !opened.includes(d.id)
    )
    if (file) {
      return go('gallery', { itemId: file.id, projectId: file.room })
    }
    talk(id)
  }
  return (
    <>
      <PlayRoom
        roomKey={place.key}
        roomId={place.id}
        paused={paused || !!journal}
        quiet={quick}
        people={staff}
        items={items}
        onPerson={talk}
        onBubble={bubble}
        onAction={handle}
        onExit={onExit}
        onProfile={(id) => go('growth', { personId: id })}
      />
      {archive.dialog}
      {owner && journal && (
        <Suspense fallback={null}>
          <DirectorJournal
            card={owner}
            journal={journal}
            company={company}
            growth={growth}
            go={go}
            close={() => browse(undefined)}
          />
        </Suspense>
      )}
    </>
  )
}

export default function Room(props: Props) {
  const { place, people, company, go } = props
  const seats = useRoomSeats(place, people, company)
  const count = Math.max(1, Math.ceil(seats.length / 5))
  const active = Math.max(0, Math.floor(seats.indexOf(props.personId ?? '') / 5))
  const change = (page: number) => props.onRow(seats[page * 5])
  const participants = useMemo(() => seats.slice(active * 5, active * 5 + 5), [seats, active])
  const activeRoom = place.projectId ?? props.projectId
  const selected =
    props.personId && participants.includes(props.personId)
      ? props.personId
      : (participants[0] ?? props.personId)
  const ActiveScene = ['equipment', 'wiring', 'discovery'].includes(place.key) ? ToolScene : Scene
  return (
    <>
      <ActiveScene
        {...props}
        participants={participants}
        projectId={activeRoom}
        personId={selected}
      />
      {count > 1 && (
        <div className="yo-page">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="上一排工位"
            onClick={() => change((active + count - 1) % count)}
          >
            <GameArt name="back" size={22} />
          </Button>
          工位 {active + 1} / {count}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="下一排工位"
            onClick={() => change((active + 1) % count)}
          >
            <GameArt name="back" className="scale-x-[-1]" size={22} />
          </Button>
        </div>
      )}
      {company.state === 'ready' && !people.length && place.key === 'boss' && (
        <aside className="yo-arrival">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <GameArt name="mail" size={22} />
            老板，楼给你留好了
          </div>
          <p className="my-2 text-xs">点地面走走，电梯能去每个部门。先找位同事，再聊今天的活。</p>
          <div className="flex gap-1">
            <Button size="sm" onClick={() => go('welcome')}>
              <GameArt name="plus" size={22} />
              选班底开张
            </Button>
            <Button size="sm" variant="ghost" onClick={() => go('elevator')}>
              <GameArt name="lift" size={22} />
              逛一圈
            </Button>
          </div>
        </aside>
      )}
      {!seats.length && place.departmentId && company.state === 'ready' && (
        <Button
          variant="outline"
          surface="office-vacancy"
          size="sm"
          onClick={() =>
            go('people', { entry: { tab: 'people', departmentId: place.departmentId } })
          }
        >
          <GameArt name="plus" size={22} />
          给这间办公室添人
        </Button>
      )}
      {place.projectId && (
        <Button
          size="sm"
          surface="office-vacancy"
          onClick={() => go('group', { projectId: place.projectId })}
        >
          <GameArt name="chat" size={22} />
          回项目群
        </Button>
      )}
    </>
  )
}
