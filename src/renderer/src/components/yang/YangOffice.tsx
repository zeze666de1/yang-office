import { BotFaceContext } from '../bots/bot-face-context'
import GrowthPortrait from './growth/Portrait'
import { useRoomSignals } from './chat/room-signals'
import Handset from './cube/Handset'
import { usePaperAlert } from './workshop/paper-alert'
import { useRoomQuestions } from './cube/use-room-questions'
import { Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { GameArt } from './illustration'
import TopBar from './building/TopBar'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { appStoreActions } from '@/store/actions'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { useCompany, useOfficePeople } from './company/roster'
import { useGrowth } from './growth/use-growth'
import { useOfficeInbox } from './chat/inbox-store'
import { roomLayout } from './rooms/catalog'
import { onOfficeVisit } from './building/route'
import { useBuilding, setBuilding } from './building/preferences'
import { type Navigate, type Place, type Destination, spaces } from './building/places'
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
  const faces = useMemo(
    () =>
      new Map(
        people.map((person) => [
          person.id,
          {
            name: person.name,
            portrait: (className?: string) => (
              <GrowthPortrait
                person={person}
                growth={growth.get(person.id)}
                className={className}
              />
            )
          }
        ])
      ),
    [people, growth]
  )
  const { room, name, quick, seen, opened } = useBuilding()
  const { requests, deliveries, issues } = useOfficeInbox()
  const [current, select] = useState<Destination>(previous)
  const [phone, setPhone] = useState<PhoneState>()
  const [lift, openLift] = useState(false)
  const places = spaces(company, people)
  const place = places.find((p) => p.id === room) ?? places[0]
  const { desk, personId, projectId } = current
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
  const open = phone !== undefined || lift
  const count =
    requests.length +
    questions.length +
    people.filter((p) => p.bubble && !requests.some((q) => q.botId === p.id)).length
  const paper = usePaperAlert()
  const badges = count + fresh.length + unread.length + Number(paper)
  const nameRef = useRef<HTMLButtonElement>(null)
  function update(next: Destination) {
    previous = next
    select(next)
  }
  function close() {
    setPhone(undefined)
    openLift(false)
    update({ personId, projectId, direct: current.direct })
  }
  function travel(next: Place) {
    setBuilding({ room: next.id })
    setPhone(undefined)
    openLift(false)
    update({
      personId: next.seats[0] ?? personId,
      projectId: next.projectId ?? projectId,
      direct: false
    })
    nameRef.current?.focus({ preventScroll: true })
  }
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
        const stillHere = company.groups.find(
          (g) => g.id === target.projectId || g.threads?.some((t) => t.id === target.projectId)
        )
        update({
          ...target,
          desk: 'company',
          entry: extra.entry ?? {
            tab,
            personId: extra.personId,
            departmentId: place.departmentId,
            groupId: tab === 'projects' || tab === 'maintenance' ? stillHere?.id : undefined,
            subject: tab === 'maintenance' ? (extra.subject ?? place.title) : undefined
          }
        })
        return
      }
      case 'art':
      case 'brief':
        update({ ...target, desk: 'bench', subject: action === 'art' ? '画图' : extra.subject })
        return
      default:
        if ((action === 'delivery' || action === 'gallery') && fresh.length) {
          if (!extra.itemId) {
            setBuilding({ seen: Math.max(seen, ...deliveries.map((d) => d.recorded)), opened: [] })
          } else if (fresh.some((d) => d.id === extra.itemId)) {
            setBuilding({ opened: [...opened, extra.itemId] })
          }
        }
        update({ ...target, desk: action })
    }
  }
  const visit = useEffectEvent((next: Destination & { answer?: string }) => {
    if (next.answer) {
      answer(next.answer)
    } else if (next.desk) {
      go(next.desk, next)
    }
  })
  useEffect(() => onOfficeVisit(visit), [])
  const onBack = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.key !== 'Escape' || open || !desk) {
      return
    }
    if (
      document.querySelector('[role="dialog"][data-state="open"],[role="menu"],[role="listbox"]')
    ) {
      return
    }
    if (
      (event.target as HTMLElement | null)?.closest?.('input,textarea,[contenteditable="true"]')
    ) {
      return
    }
    close()
  })
  useEffect(() => {
    const esc = (e: KeyboardEvent) => onBack(e)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const main = roomLayout(place.key).interactions[0]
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
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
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
                  go={go}
                  onAnswer={answer}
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
                />
              )}
            </Suspense>
          </RecoverableRenderErrorBoundary>
          {!desk && (
            <>
              <div className="yo-compass">
                <Button size="sm" variant="ghost" onClick={() => go('elevator')}>
                  <GameArt name="lift" size={24} />
                  电梯
                </Button>
                {place.id !== 'boss' && (
                  <Button variant="ghost" size="sm" onClick={() => travel(places[0])}>
                    <GameArt name="home" size={24} />
                    回办公室
                  </Button>
                )}
                {place.id === 'boss' && (
                  <Button variant="ghost" size="sm" onClick={() => go('projects')}>
                    <GameArt name="project" size={24} />
                    项目清单
                  </Button>
                )}
              </div>
              {(count > 0 || fresh.length > 0 || issues.length > 0 || paper) && (
                <button type="button" className="yo-push" onClick={() => go('letters')}>
                  <GameArt name="mail" size={24} />
                  <span className="min-w-0 truncate">
                    {count
                      ? `${requests[0]?.name ?? questions[0]?.name ?? '同事'} 等你回话 · ${count}`
                      : fresh.length
                        ? `${fresh[0].filename} · 新交付`
                        : (issues[0] ?? '今日发现到了 · 读本机原稿')}
                  </span>
                </button>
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
              {main?.label ?? '开工'}
            </button>
            <span className="min-w-0 flex-1 truncate">{place.note}</span>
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
            className="yo-paper yo-map gap-0 overflow-hidden p-0"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              nameRef.current?.focus({ preventScroll: true })
            }}
          >
            <DialogTitle className="yo-cap">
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
                  current={place}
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
