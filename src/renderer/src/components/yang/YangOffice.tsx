import { BotFaceContext } from '../bots/bot-face-context'
import { findBotGroupRoom } from '../../../../shared/bots/bot-group'
import { officeFaces } from './growth/Portrait'
import { useRoomSignals } from './chat/room-signals'
import Handset from './cube/Handset'
import { usePaperAlert } from './workshop/paper-alert'
import { useRoomQuestions } from './cube/use-room-questions'
import { Suspense, useMemo, useRef, useState } from 'react'
import { GameArt } from './illustration'
import TopBar from './building/TopBar'
import { RoomCompass } from './building/RoomCompass'
import { RoomMail } from './building/RoomMail'
import { locateRoom, projectOnBoard } from './building/directors'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { appStoreActions } from '@/store/actions'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { useCompany, useOfficePeople } from './company/roster'
import { useGrowth } from './growth/use-growth'
import { useLeisureRuntime } from './engines/Leisure'
import { useSpace } from './space'
import { LayoutButton, StudioHost } from './studio/StudioHost'
import { useOfficeVisit, useWorksVisit } from './use-works-visit'
import { useOfficeInbox } from './chat/inbox-store'
import { roomLayout } from './rooms/catalog'
import { useDeskEscape } from './building/route'
import { useBuilding, setBuilding } from './building/preferences'
import {
  type Navigate,
  type Place,
  type Destination,
  projectRoomId,
  spaces
} from './building/places'
import type { PhoneState } from './building/Phone'

const Room = lazy(() => import('./building/Room'))
const Directory = lazy(() => import('./building/LiveDirectory'))
const Phone = lazy(() => import('./building/Phone'))
const Counter = lazy(() => import('./building/Counter'))

let previous: Destination = {}
export default function YangOffice(): React.JSX.Element {
  const company = useCompany()
  const signals = useRoomSignals()
  const questions = useRoomQuestions(signals)
  const people = useOfficePeople(questions)
  const growth = useGrowth(people)
  useLeisureRuntime(company, growth)
  const faces = useMemo(() => officeFaces(people, (id) => growth.get(id)), [people, growth])
  const { room, name, quick, seen, opened } = useBuilding()
  const { requests, deliveries, issues } = useOfficeInbox()
  const [current, select] = useState<Destination>(previous)
  const [phone, setPhone] = useState<PhoneState>()
  const [lift, openLift] = useState(false)
  const [studioBusy, setStudioBusy] = useState(false)
  const space = useSpace()
  const places = spaces(company, people, space)
  const { department, offices, place } = locateRoom(places, room, growth)
  const { desk, projectId } = current
  const host = place.parent && growth.get(place.seats[0])
  const personId = desk ? current.personId : (host?.id ?? current.personId)
  const board = host && projectOnBoard(host, signals, projectId)
  const unread = signals.filter((g) => g.unread && !g.latestQuestion)
  const roomId = projectId ?? place.projectId
  const waiting = useMemo(
    () =>
      new Set([
        ...requests.map((r) => r.botId),
        ...questions.map((q) => q.botId),
        ...people.filter((p) => p.bubble).map((p) => p.id)
      ]),
    [requests, people, questions]
  )
  const fresh = deliveries.filter((r) => r.recorded > seen && !opened.includes(r.id))
  const open = phone !== undefined || lift || studioBusy
  const direct = requests.length + questions.length
  const question = requests[0]?.kind === 'question' ? requests[0] : questions[0]
  const count = direct + people.filter((p) => p.bubble).length
  const shortcut = !open && direct === 1 ? question?.id : undefined
  const sender = requests[0] ?? questions[0]
  const reply = sender && { count: direct, by: company.people.find((p) => p.id === sender.botId) }
  const suffix = !count && fresh.length ? ' · 新交付' : ''
  const paper = usePaperAlert()
  const badges = count + fresh.length + unread.length + Number(paper)
  const nameRef = useRef<HTMLButtonElement>(null)
  function update(next: Destination) {
    // A shelf click belongs to this visit, even when the office restores the last desk.
    previous = next.bookmark ? { ...next, bookmark: undefined } : next
    select(next)
  }
  function close() {
    setPhone(undefined)
    openLift(false)
    update({ personId, projectId, direct: current.direct })
  }
  function travel(next: Place, seat?: string) {
    const selected = seat ?? (next.id === place.parent?.id ? place.seats[0] : undefined)
    const owner = next.parent && growth.get(next.seats[0])
    setBuilding({ room: next.id })
    setPhone(undefined)
    openLift(false)
    update({
      personId: selected && next.seats.includes(selected) ? selected : (next.seats[0] ?? personId),
      projectId: owner
        ? projectOnBoard(owner, signals, projectId)?.id
        : (next.projectId ?? projectId),
      direct: false
    })
    nameRef.current?.focus({ preventScroll: true })
  }
  const visitProjectRoom = (id: string) =>
    places.filter((p) => p.id === projectRoomId(id)).forEach((next) => travel(next))
  const { root, visit } = useWorksVisit(places, growth, desk || open ? undefined : place.id, travel)
  function answer(id: string) {
    openLift(false)
    setPhone({ page: 'letters', answer: id })
  }
  const go: Navigate = (action, extra = {}) => {
    setPhone(undefined)
    openLift(false)
    const target: Destination = { personId, projectId: roomId, ...extra }
    switch (action) {
      case 'work':
        appStoreActions.closeOfficePage()
        return
      case 'elevator':
      case 'tour':
        openLift(true)
        return
      case 'phone':
      case 'letters':
      case 'access':
        setPhone({
          page:
            action === 'letters' || (action === 'phone' && (count || paper))
              ? 'letters'
              : action === 'access'
                ? 'tools'
                : 'recent'
        })
        return
      case 'group':
      case 'chat':
        update({
          ...target,
          desk: 'chat',
          direct: action === 'chat' ? (extra.direct ?? current.direct) : false
        })
        return
      case 'call': {
        const id = extra.personId ?? place.seats[0]
        if (!id) {
          setPhone({ page: 'people' })
          return
        }
        update({ ...target, desk: 'chat', personId: id, direct: true })
        return
      }
      case 'projects':
      case 'maintenance':
      case 'people':
      case 'company': {
        const tab = action === 'company' ? 'projects' : action
        const stillHere = findBotGroupRoom(company.groups, target.projectId ?? '')?.group
        update({
          ...target,
          desk: 'company',
          entry: extra.entry ?? {
            tab,
            personId: extra.personId,
            departmentId: place.departmentId,
            groupId: tab === 'projects' || tab === 'maintenance' ? stillHere?.id : undefined,
            repairSite: tab === 'maintenance' ? extra.repairSite : undefined,
            subject: tab === 'maintenance' ? (extra.subject ?? place.title) : undefined
          }
        })
        return
      }
      case 'art':
      case 'brief':
        update({ ...target, desk: 'bench', subject: action === 'art' ? '画图' : extra.subject })
        return
      case 'bench':
      case 'delivery':
      case 'discovery':
      case 'engines':
      case 'gallery':
      case 'gear':
      case 'growth':
      case 'history':
      case 'knowledge':
      case 'ledger':
      case 'life':
      case 'welcome':
      case 'wiring':
        if (
          (action === 'delivery' || action === 'gallery') &&
          extra.itemId &&
          fresh.some((d) => d.id === extra.itemId)
        ) {
          setBuilding({ opened: [...opened, extra.itemId] })
        }
        update({ ...target, desk: action })
    }
  }
  useOfficeVisit(company, places, growth, answer, go)
  const rememberBook = useDeskEscape(!!desk && !open, close, root, place.id, current)
  const loading = (
    <div className="yo-loading" role="status">
      正在开门…
    </div>
  )
  return (
    <BotFaceContext.Provider value={faces}>
      <div
        className="yang-office yo-paper flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        data-testid="yang-office"
        data-room={place.id}
        data-quick={quick}
      >
        <TopBar
          nameRef={nameRef}
          name={name}
          place={place}
          desk={desk}
          go={go}
          home={() => travel(places[0])}
          close={close}
          count={badges}
        />
        <main ref={root} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <RecoverableRenderErrorBoundary
            boundaryId={`office.${desk ?? 'play'}`}
            surface="page"
            resetKey={(desk ?? 'play') + place.id}
            title="这间房没打开"
            description="可以重试，或搭电梯去其他房间。"
          >
            <Suspense fallback={loading}>
              {!desk ? (
                <Room
                  key={place.id}
                  place={place}
                  company={company}
                  people={people}
                  growth={growth}
                  paused={open}
                  rememberBook={rememberBook}
                  go={go}
                  onAnswer={answer}
                  onExit={() => (place.parent ? travel(place.parent) : go('elevator'))}
                  onRow={(id) => update({ ...current, personId: id })}
                  board={board}
                  personId={personId}
                  projectId={roomId}
                />
              ) : desk === 'chat' && phone ? (
                <div className="yo-loading" role="status">
                  对话已切到命令方块，收起后回到这里。
                </div>
              ) : (
                <Counter
                  place={place}
                  company={company}
                  target={current}
                  people={people}
                  growth={growth}
                  go={go}
                  update={update}
                  close={close}
                  onProjectRoom={visitProjectRoom}
                />
              )}
            </Suspense>
          </RecoverableRenderErrorBoundary>
          {!desk && (
            <>
              <RoomCompass
                place={place}
                home={places[0]}
                offices={offices}
                go={go}
                visit={travel}
              />
              {(count > 0 || fresh.length > 0 || issues.length > 0 || paper) && (
                <RoomMail go={go} questionId={shortcut} suffix={suffix} reply={reply}>
                  {direct
                    ? sender?.name
                    : count
                      ? `岗位事项 · ${count} 位同事`
                      : fresh.length
                        ? fresh[0].filename
                        : (issues[0] ?? '今日发现到了 · 读本机原稿')}
                </RoomMail>
              )}
            </>
          )}
          <div hidden={!!desk}>
            <Handset count={badges} onOpen={() => go('phone')} />
          </div>
        </main>
        {!desk && (
          <footer className="yo-footer">
            <button
              type="button"
              onClick={() => go(place.action, { personId: place.seats[0], projectId: roomId })}
            >
              <GameArt name="spark" size={24} />
              {roomLayout(place.key).interactions[0]?.label ?? '开工'}
            </button>
            <span className="min-w-0 flex-1 truncate">
              {board ? `${board.working ? '正在跟进' : '在组'} · ${board.name}` : place.note}
            </span>
            <LayoutButton />
            {company.state === 'ready' ? (
              <button type="button" onClick={() => go('growth')}>
                <GameArt name="people" size={24} />
                {people.length} 位同事
              </button>
            ) : (
              <button type="button" onClick={() => go('people')}>
                {company.state === 'loading' ? '名册载入中' : '查看员工连接'}
              </button>
            )}
            <button type="button" onClick={() => go('access')}>
              <GameArt name="map" size={24} />
              一键办事
            </button>
            <button type="button" onClick={() => go('life')}>
              <GameArt name="coffee" size={24} />
              茶水间
            </button>
          </footer>
        )}
        <StudioHost
          key={`${place.id}/${visit}`}
          place={place}
          places={places}
          people={people}
          go={go}
          onBusy={setStudioBusy}
        />
        {phone && (
          <Suspense fallback={null}>
            <Phone
              key={phone.page + (phone.answer ?? '')}
              phone={phone}
              current={current}
              go={go}
              people={people}
              groups={company.groups}
              growth={growth}
              places={places}
              visit={travel}
              close={() => setPhone(undefined)}
            />
          </Suspense>
        )}
        <Dialog open={lift} onOpenChange={openLift}>
          <DialogContent
            showCloseButton={false}
            aria-describedby={undefined}
            surface="yang-map"
            className="overflow-hidden"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              nameRef.current?.focus({ preventScroll: true })
            }}
          >
            <DialogTitle variant="yang-map">
              <span>观景电梯</span>
              <Button
                className="ml-auto"
                variant="ghost"
                size="icon-sm"
                onClick={() => openLift(false)}
                aria-label="关上电梯"
              >
                <GameArt name="close" size={24} />
              </Button>
            </DialogTitle>
            <Suspense fallback={loading}>
              {lift && (
                <Directory
                  company={company}
                  people={people}
                  growth={growth}
                  current={department}
                  places={places}
                  visit={travel}
                  unread={waiting}
                  onTeam={() => go('people')}
                />
              )}
            </Suspense>
          </DialogContent>
        </Dialog>
      </div>
    </BotFaceContext.Provider>
  )
}
