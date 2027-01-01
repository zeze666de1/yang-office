import { useRoomSeats } from './use-room-seats'
import { roomNotice } from './guests'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { companyKey } from '../company/profile-key'
import { liveLayout, seatAssignments, useSpace } from '../space'
import { useDeskAction } from '../space/CheckedTool'
import { displayTool } from '../space/action'
import { useHomeSeats } from '../space/use-home-seats'
import { useOpenLayoutFromSpot } from '../studio'
import { useArchive } from './stations/Archive'
import { Suspense, useMemo, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { RoomControls } from './tower/RoomControls'
import { useOfficeInbox } from '../chat/inbox'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/use-growth'
import { useLifeMute } from '../life/preferences'
import PlayRoom, { type PlayItem, type PlayPerson } from '../play'
import { staffAppearance } from '../play/cast'
import { roomLayout } from '../rooms/catalog'
import { statusNames } from '../scene/floor'
import { useWorkshopItems, type WorkshopItem } from '../workshop/use-workshop'
import { useFacility } from '../workshop/use-facility'
import { type Navigate, type Place, onObject, repairSiteOf } from './places'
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
  rememberBook?: (spot: string) => void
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
  rememberBook,
  gear = noGear
}: ObjectProps & { gear?: WorkshopItem[] }) {
  const { requests, deliveries } = useOfficeInbox()
  const { quick, seen, opened } = useBuilding()
  const profile = useAppStoreKey('activeOrcaProfileId')
  const positionId = profile ? companyKey(place.id, profile) : null
  const space = useSpace()
  const layout = liveLayout(place, space)
  const site = place.projectId
  const project = company.groups.find((g) => g.id === site)
  const assigned = useMemo(
    () => layout && seatAssignments(place, place.seats, space, project?.members),
    [layout, place, space, project]
  )
  const desk = useDeskAction(paused ? null : positionId, layout, assigned, company, site, go)
  const openSpot = useOpenLayoutFromSpot(paused)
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
      const state = p.status && statusNames[p.status]
      const slot = assigned?.get(id)
      const seat = slot && layout?.seats.find((s) => s.instanceId === slot.instanceId)
      list.push({
        ...p,
        ...staffAppearance(p, g),
        seatId: seat?.instanceId,
        stand: seat?.stand,
        visit: seat?.visit,
        mood: g?.mood,
        ...roomNotice(p, requests, deliveries, seen, opened),
        visitor: isBoss && !seat,
        collaboration: board?.working ? board.id : place.projectId,
        activity: state || undefined,
        aside: muted(id) ? '' : g?.aside,
        equipment: g?.interests[0]
      })
    }
    return list
  }, [
    assigned,
    layout,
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
  const actions = (layout?.layout ?? roomLayout(place.key)).interactions
  const station =
    place.key === 'wiring' ? 'wiring' : place.key === 'discovery' ? 'discovery' : 'gear'
  const equipped = displayTool(gear, station, personId)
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
      const deskId = assigned?.get(facility.target.personId)?.parentId
      objects.push(deskId ? { ...facility.item, anchor: `piece/${deskId}` } : facility.item)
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
    assigned,
    equipped,
    place.key,
    files,
    archive.items,
    project,
    company.groups
  ])
  function talk(id: string) {
    go('call', { personId: id })
  }
  function handle(spot: string) {
    let id = spot
    const instanceId = id.startsWith('piece/') ? id.slice(6) : undefined
    if (layout && assigned && instanceId) {
      const action = desk.select(instanceId)
      if (action?.kind === 'tool') {
        return
      }
      if (action?.kind === 'person') {
        return talk(action.id)
      }
      if (action?.kind === 'project') {
        return go('group', { personId: action.id, projectId: action.projectId })
      }
      if (!action) {
        return openSpot(id, instanceId)
      }
      id = action.anchor
    }
    if (owner && (id === 'board' || id === 'files' || id === 'frame')) {
      return browse(id)
    }
    if (archive.open(id, spot, rememberBook)) {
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
      if (equipped && equipped.id === id.slice(5)) {
        return go(station, { personId, projectId, itemId: equipped.id })
      }
      return
    }
    const action = onObject(place, id)
    // Lobby lifts open the contact picker or project list, even after a visit or a group chat.
    if (place.key === 'lobby' && (id === 'people' || id === 'projects')) {
      return go(action, { personId: undefined, projectId: undefined })
    }
    go(action, {
      // Let the caller choose a contact at an unstaffed interview booth.
      personId: place.key === 'hr' && id === 'booth' && !place.seats.length ? undefined : personId,
      projectId,
      projectFiles: id === 'files' && !!site,
      repairSite: action === 'maintenance' ? repairSiteOf(layout, instanceId) : undefined,
      subject: actions.find((a) => a.id === id)?.label
    })
  }
  function bubble(id: string) {
    const record = staff.find((p) => p.id === id)?.handoff
    if (!record) {
      return talk(id)
    }
    if (record.kind === 'request') {
      return onAnswer(record.id)
    }
    const file = deliveries.find((d) => d.id === record.id && d.person === id)
    if (file) {
      return go('gallery', { itemId: file.id, projectId: file.room })
    }
  }
  return (
    <>
      <PlayRoom
        key={profile}
        positionId={positionId}
        space={layout}
        roomKey={place.key}
        roomId={place.id}
        returnToDepartment={!!place.parent}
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
      {desk.verification}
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
  const space = useHomeSeats(company, people)
  const size = Math.max(5, liveLayout(place, space)?.seats.length ?? 0)
  const count = Math.max(1, Math.ceil(seats.length / size))
  const active = Math.max(0, Math.floor(seats.indexOf(props.personId ?? '') / size))
  const change = (page: number) => props.onRow(seats[page * size])
  const participants = useMemo(
    () => seats.slice(active * size, (active + 1) * size),
    [seats, active, size]
  )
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
      <RoomControls
        count={count}
        active={active}
        change={change}
        seats={seats}
        place={place}
        roomId={props.projectId}
        people={people}
        company={company}
        go={go}
      />
    </>
  )
}
