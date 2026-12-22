import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import {
  Suspense,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useNow } from '@/lib/window-activity/use-now'
import { useOfficeInbox } from '../chat/inbox-store'
import { useRoomSignals } from '../chat/room-signals'
import { GameArt } from '../illustration'
import { Dial, Hint, Key, keys } from '../cube/Keys'
import {
  activeChat,
  advance,
  canUseKeys,
  recentRooms,
  contactNames,
  labelFor,
  screenKey,
  shortTime,
  toDesk,
  type Contact,
  type Cube,
  type PhoneProps,
  type Screen
} from '../cube/navigation'
import { Recent, People } from '../cube/Contacts'
import type { Filter } from '../cube/feed'
import { QuestionOrigin } from '../cube/FollowUp'
import { useRoomQuestions } from '../cube/use-room-questions'
import { usePaperAlert } from '../workshop/paper-alert'
import { Mailbox } from '../cube/Mailbox'
import { useBuilding } from './preferences'
import { PhoneApps } from './PhoneApps'

export type { PhonePage, PhoneState } from '../cube/navigation'
export { shortTime } from '../cube/navigation'

const OfficeChat = lazy(() => import('../chat'))
const News = lazy(() => import('../cube/News'))

// A bookmark is only a route. The native chat owns the draft, attachments and conversation.
let bookmark: Contact | undefined

export default function Phone({ phone, close, ...props }: PhoneProps) {
  const [stack, navigate] = useState<Screen[]>([phone])
  const [awake, wake] = useState(true)
  const [search, setSearch] = useState({ recent: '', people: '' })
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [topic, setTopic] = useState('')
  const [last, remember] = useState(() => activeChat(props.current) ?? bookmark)
  const { name, seen, opened } = useBuilding()
  const now = useNow(30_000)
  const signals = useRoomSignals()
  const questions = useRoomQuestions(signals)
  const inbox = useOfficeInbox()
  const paper = usePaperAlert()
  const rooms = useMemo(
    () => recentRooms({ groups: props.groups, signals }),
    [props.groups, signals]
  )
  const names = useMemo(() => contactNames(props.growth), [props.growth])
  const waiting = props.people.filter(
    (p) => p.bubble && !inbox.requests.some((r) => r.botId === p.id)
  )
  const answers = inbox.requests.length + waiting.length + questions.length
  const unread = rooms.filter((s) => s.unread).length
  const fresh = inbox.deliveries.filter((r) => r.recorded > seen && !opened.includes(r.id))
  const screen = stack.at(-1) ?? phone
  const target = screen.page === 'chat' ? screen.target : undefined
  const origin = target?.question
    ? questions.find((q) => q.id === target.question && q.room === target.id)
    : undefined
  const active = screenKey(screen)
  const open = (next: Screen) => navigate((trail) => advance(trail, next))
  const back = () => {
    if (stack.length > 1) {
      navigate((trail) => trail.slice(0, -1))
    } else {
      wake(false)
    }
  }
  const cube: Cube = {
    ...props,
    close,
    signals,
    names,
    rooms,
    inbox,
    waiting,
    questions,
    fresh,
    open,
    last,
    back,
    chat: (contact) => open({ page: 'chat', target: contact })
  }
  const scroll = useRef<HTMLDivElement>(null)
  const offsets = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const viewport = scroll.current
    if (viewport) {
      viewport.scrollTop = offsets.current.get(active) ?? 0
    }
  }, [active])
  useEffect(() => {
    if (target) {
      bookmark = target
      remember(target)
    }
  }, [target])
  const returnToDesk = useEffectEvent(close)
  useEffect(() => {
    if (awake) {
      return
    }
    const timer = window.setTimeout(
      () => returnToDesk(),
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 215
    )
    return () => window.clearTimeout(timer)
  }, [awake])
  const pageTitle = target
    ? (labelFor(target, cube) ?? '工作会话')
    : keys.find(([key]) => screen.page === key)?.[1]
  return (
    <Sheet open={awake} onOpenChange={wake}>
      <SheetContent
        aria-describedby={undefined}
        showCloseButton={false}
        data-cube-page={screen.page}
        className="yo-phone yo-paper !border-0 !bg-transparent !outline-0 motion-safe:transition-[width] motion-safe:duration-200"
        style={{
          width: target ? 'min(48rem, calc(100vw - 2rem))' : 'min(30rem, calc(100vw - 2rem))',
          height: 'min(52rem, calc(100dvh - 3.5rem))'
        }}
        overlayClassName="bg-black/25"
        onEscapeKeyDown={(event) => {
          if (!canUseKeys(event)) {
            event.preventDefault()
            return
          }
          if (stack.length > 1) {
            event.preventDefault()
            back()
          }
        }}
        onKeyDown={(event) => {
          if (
            !event.altKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.metaKey ||
            !(event.target instanceof Element) ||
            event.target.closest('[role=dialog]') !== event.currentTarget ||
            !canUseKeys(event.nativeEvent)
          ) {
            return
          }
          const key = keys.find((_, i) => event.code === `Digit${i + 1}`)
          if (key) {
            open({ page: key[0] })
          } else if (event.code === 'KeyM') {
            open({ page: 'letters' })
          } else if (event.code === 'ArrowLeft') {
            back()
          } else {
            return
          }
          event.preventDefault()
        }}
      >
        <div className="ga-device flex min-h-0 flex-1 flex-col gap-1 p-[clamp(14px,3vh,22px)]">
          <header className="ga-bar flex shrink-0 items-center gap-1 px-2 py-1.5 text-(--yang-parchment)">
            {stack.length > 1 ? (
              <Key icon="back" label="返回上一页" onClick={back} size={28} />
            ) : (
              <GameArt name={target ? 'cubeCall' : answers ? 'cubeMail' : 'cubeOpen'} size={43} />
            )}
            <div className="min-w-0 flex-1">
              <SheetTitle className="yo-key-label truncate text-inherit">
                {pageTitle}
                <span className="max-[430px]:sr-only"> · 命令方块</span>
              </SheetTitle>
              <div className="truncate text-xs opacity-85">
                {shortTime(now)} · {name}
              </div>
            </div>
            <Key
              icon={answers ? 'bell' : 'answer'}
              label="待答"
              onClick={() => open({ page: 'letters' })}
              className="ga-button px-3 text-(--yang-ink)"
            >
              待答{answers > 0 && ` ${answers}`}
            </Key>
            <Key icon="close" size={26} label="收起手机" onClick={() => wake(false)} />
          </header>
          {target ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-background text-foreground">
              <div className="flex shrink-0 items-center gap-1 px-2 text-xs">
                <GameArt name="cubeCall" size={36} />
                <b className="min-w-0 flex-1 truncate">
                  {target.kind === 'dm' ? '单聊' : '群聊'} · {pageTitle}
                </b>
                <Key
                  icon="work"
                  className="ga-button px-3 text-(--yang-ink)"
                  onClick={() => toDesk(props.go, target)}
                >
                  大工作台
                </Key>
              </div>
              {origin && <QuestionOrigin item={origin} replyId={target.replyId} />}
              <div className="min-h-0 flex-1">
                <Suspense fallback={<Hint icon="cubeCall" title="正在接通…" />}>
                  <OfficeChat
                    personId={target.kind === 'dm' ? target.id : undefined}
                    projectId={target.kind === 'room' ? target.id : undefined}
                    onPerson={(id) => cube.chat({ kind: 'dm', id })}
                    onProject={(id) => cube.chat({ kind: 'room', id })}
                    onClose={back}
                  />
                </Suspense>
              </div>
            </div>
          ) : (
            <div className="ga-panel flex min-h-0 flex-1 flex-col p-2.5 [--background:var(--yo-marble)] [--foreground:var(--yang-ink)] [--muted-foreground:var(--yo-lacquer)] [--card:var(--yo-marble)] [--card-foreground:var(--yang-ink)] [--accent:var(--yang-parchment)] [--accent-foreground:var(--yang-ink)] [--muted:var(--yang-parchment)] [--primary:var(--yang-ink)] [--primary-foreground:var(--yang-parchment)] [--ring:var(--yo-lacquer)]">
              <div
                key={active}
                ref={scroll}
                onScroll={(event) => offsets.current.set(active, event.currentTarget.scrollTop)}
                className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 motion-safe:animate-in motion-safe:slide-in-from-bottom-1 motion-safe:[--tw-enter-opacity:1] motion-safe:duration-150"
              >
                {screen.page === 'recent' && (
                  <Recent
                    cube={cube}
                    only={onlyUnread}
                    setOnly={setOnlyUnread}
                    query={search.recent}
                    write={(recent) => setSearch({ ...search, recent })}
                  />
                )}
                {screen.page === 'people' && (
                  <People
                    cube={cube}
                    query={search.people}
                    write={(people) => setSearch({ ...search, people })}
                  />
                )}
                {screen.page === 'letters' && <Mailbox cube={cube} answer={screen.answer} />}
                {screen.page === 'tools' && (
                  <PhoneApps
                    go={props.go}
                    places={props.places}
                    visit={props.visit}
                    close={close}
                  />
                )}
                {screen.page === 'news' && (
                  <Suspense fallback={<Hint icon="image" title="正在翻相册…" />}>
                    <News
                      cube={cube}
                      filter={filter}
                      choose={setFilter}
                      topic={topic}
                      setTopic={setTopic}
                    />
                  </Suspense>
                )}
              </div>
            </div>
          )}
          <Dial
            screen={screen}
            counts={{ recent: unread, letters: answers + Number(paper), news: fresh.length }}
            open={open}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}
