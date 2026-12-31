import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent
} from 'react'
import { FastForward } from 'lucide-react'
import { GameArt } from '../illustration'
import { GameWings } from '../illustration/GameWings'
import { LayerPass, useRoomLayers } from '../rooms/RoomLayers'
import { propOpacity, stageLayers } from '../rooms/stage'
import { Encounter } from './Encounter'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fallbackArt } from './cast'
import { useLifeMute } from '../life/preferences'
import { Pawn, Conversation } from './actors'
import { distance } from './floor'
import { ObjectSpot } from './ObjectSpot'
import { Handover } from './Handover'
import { animate } from './paint'
import { Room } from './room'
import { availableSpeech } from './staff'
import { pawnLabel } from './labels'
import { MotorBackdrop, RidingDialog, useRiding } from './RidingDialog'
import type { PlayRoomProps } from './types'
import './play.css'
import './motion.css'
import '../rooms/vista.css'

export type { PlayRoomProps, PlayItem, PlayPerson } from './types'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const quiet = () => reducedMotion().matches
function subscribe(callback: () => void) {
  const query = reducedMotion()
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

const directions: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0]
}

function keyControl(e: KeyboardEvent, room: Room) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || room.paused) {
    return
  }
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (e.repeat && e.key === 'Enter') {
    e.preventDefault()
    return
  }
  if (key === 'Escape' && (room.chat || room.action)) {
    e.preventDefault()
    e.stopPropagation()
    room.cancel()
  } else if (Object.hasOwn(directions, key)) {
    e.preventDefault()
    e.stopPropagation()
    const [x, y] = room.boss.foot
    const [dx, dy] = directions[key]
    room.walk([x + dx * 5, y + dy * 7.5])
  } else if (
    key === ' ' &&
    e.target instanceof HTMLElement &&
    e.target.classList.contains('yp-ground')
  ) {
    e.preventDefault()
    if (!e.repeat) {
      room.skip()
    }
  }
}

function interactHere(room: Room) {
  const choices = [
    { point: room.floor.spawn, run: () => room.exit() },
    ...room.fixtures.map((spot) => ({ point: spot.stand, run: () => room.use(spot.id) })),
    ...[...room.people].map(([id, actor]) => ({ point: actor.foot, run: () => room.meet(id) }))
  ]
  const from = room.boss.foot
  choices.sort((a, b) => distance(a.point, from) - distance(b.point, from))
  choices[0]?.run()
}

function Stage({ data: source }: { data: PlayRoomProps }) {
  const { data, displayed, opened, close } = useRiding(source)
  const [room] = useState(() => new Room(data))
  const [marks, setMarks] = useState(false)
  const reduced = useSyncExternalStore(subscribe, quiet, () => true)
  const calm = reduced || !!data.quiet
  const muted = useLifeMute()
  const screen = useSyncExternalStore(room.subscribe, room.snapshot)
  const host = useRef<HTMLDivElement>(null)
  const plan = room.space?.plan
  const snapshot = useRoomLayers(room.key, plan, room.id)
  const layers = plan && snapshot
  const driver = useRef<ReturnType<typeof animate> | undefined>(undefined)
  useLayoutEffect(() => {
    room.sync(data, calm, muted)
  }, [data, room, calm, muted])
  useLayoutEffect(() => {
    const target = host.current
    if (!target) {
      return
    }
    if (layers) {
      stageLayers.set(target, layers)
    }
    const mounted = animate(target, room)
    driver.current = mounted
    return () => {
      driver.current = undefined
      mounted.dispose()
      stageLayers.delete(target)
    }
  }, [room, layers])
  useLayoutEffect(() => () => room.remember(true), [room])
  useLayoutEffect(() => {
    driver.current?.sync()
  }, [room, screen, layers])
  const { art, layout } = room
  const { actors, chat, chatFoot, camera, destination, action } = screen
  const invitation = useRef(false)
  const choices = calm && !chat && !action && !screen.paused ? availableSpeech(room) : []
  const chatId = chat?.person?.id
  useLayoutEffect(() => {
    if (!chatId && !invitation.current) {
      return
    }
    // The walking speech bubble and the chosen reply both unmount on activation.
    const panel = host.current?.closest('.yp-room')
    invitation.current = !!chatId
    const active = document.activeElement
    if (!calm && active !== document.body && !panel?.contains(active)) {
      return
    }
    const selector = chatId ? '.yp-replies button' : calm ? '[data-invite]' : '.yp-ground'
    panel?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
  }, [chatId, screen.reply, calm])
  const paper: CSSProperties = plan
    ? {}
    : {
        backgroundImage: `url("${art.url}")`,
        backgroundPosition: `${art.col * 100}% ${art.row * 100}%`,
        backgroundSize: `${art.columns * 100}% ${art.rows * 100}%`
      }
  const upperChat = chatFoot !== undefined && chatFoot >= (calm ? 58 : 68)
  function framing(zoom: number, center: number) {
    const pan = (value: number, at: number) =>
      Math.max(100 - 100 * zoom, Math.min(0, at - value * zoom))
    return `translate(${pan(camera.x, 50)}%,${pan(camera.y, center)}%) scale(${zoom})`
  }
  const view = framing(camera.zoom, 50)
  const closeUp = {
    '--yr-short-shot': framing(1.34, upperChat ? 83 : 40),
    transform: `var(--yr-shot, ${view})`
  }
  const lens = chatFoot !== undefined && !calm ? closeUp : { transform: view }
  const toLift = !data.rehearsal && !data.returnToDepartment
  const doorLabel = data.rehearsal ? '返回演练起点' : toLift ? '出门' : '出门回部门'
  const hints = marks ? '收起物件名称' : '标出可互动的物件'
  return (
    <>
      <section
        className="yp-room"
        aria-label={data.rehearsal ? '接待走位演练' : '室内漫游'}
        data-room={room.key}
        data-quiet={calm}
        data-paused={!!data.paused}
        data-marks={marks}
        data-enter={action?.kind === 'entry'}
        data-leave={screen.exiting}
        data-hold={screen.holding}
        data-talking={!!chat}
        data-framing={chatFoot !== undefined}
        data-chat-above={upperChat}
        data-chat-wall={chatFoot !== undefined && chatFoot < 35}
        data-activity={action?.kind ?? 'idle'}
        inert={!!data.paused}
        onKeyDown={(e) => {
          if (marks && e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setMarks(false)
          } else {
            keyControl(e, room)
          }
        }}
      >
        <GameWings roomKey={room.key.replace(/^director-/, '')} />
        <div className={layers ? 'yr-vista' : 'yp-glow'} style={paper} aria-hidden />
        <div className="yp-aperture">
          <div
            ref={host}
            className="yp-stage"
            onClickCapture={() => setMarks(false)}
            style={{ ...paper, ...lens }}
          >
            {layers && <LayerPass layers={layers} pass="foundation" />}
            <MotorBackdrop maintenance={room.key === 'maintenance'} displayed={displayed} />
            <div className="yp-backup" aria-hidden>
              {layers && (
                <LayerPass
                  layers={layers}
                  pass="objects"
                  opacity={chat ? (layer) => propOpacity(layer, room) : undefined}
                />
              )}
              {actors.map((actor) => (
                <span
                  key={actor.person ? `actor:${actor.person.id}` : 'boss'}
                  data-play-figure=""
                  className="yp-figure"
                  data-fairy={!!actor.person?.fairy}
                  style={fallbackArt(actor)}
                />
              ))}
              {!plan &&
                layout.foreground.map((layer) => (
                  <span
                    key={JSON.stringify(layer.outline)}
                    className="yp-cut"
                    style={{
                      ...paper,
                      zIndex: Math.round(layer.depth * 100),
                      clipPath: `polygon(${layer.outline.map(([x, y]) => `${x}% ${y}%`).join(',')})`
                    }}
                  />
                ))}
            </div>
            <button
              type="button"
              className="yp-ground"
              aria-label="点地行走，也可用方向键移动，回车靠近身边的人或物"
              onClick={(e) => {
                if (!e.detail) {
                  interactHere(room)
                  return
                }
                const box = e.currentTarget.getBoundingClientRect()
                if (box.width && box.height) {
                  room.walk([
                    ((e.clientX - box.left) * 100) / box.width,
                    ((e.clientY - box.top) * 100) / box.height
                  ])
                }
              }}
            />
            {destination && (
              <span
                className="yp-target"
                style={{ left: `${destination[0]}%`, top: `${destination[1]}%` }}
                aria-hidden
              />
            )}
            <div className="yp-things">
              {screen.fixtures.map((s) => (
                <ObjectSpot
                  key={s.id}
                  spot={s}
                  layers={layers}
                  room={room}
                  active={action?.kind === 'item' && action.id === s.id}
                />
              ))}
            </div>
            <div
              className="yp-people"
              data-crowded={actors.length > 4}
              data-shared={actors.length > 2}
            >
              {actors.map((actor) => (
                <Pawn
                  key={actor.person ? `actor:${actor.person.id}` : 'boss'}
                  actor={actor}
                  room={room}
                  screen={screen}
                  profile={data.onProfile}
                />
              ))}
            </div>
            <Handover screen={screen} />
            <button
              type="button"
              className="yp-door"
              aria-label={doorLabel}
              onClick={() => room.exit()}
            >
              <GameArt name={toLift ? 'lift' : 'back'} size="clamp(22px, 4.2cqw, 42px)" />
              <span>{data.rehearsal ? '回起点' : doorLabel}</span>
            </button>
          </div>
        </div>
        <Encounter screen={screen} room={room} />
        {!chat && (
          <div className="yp-controls">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  surface="office-slot"
                  aria-label={hints}
                  aria-pressed={marks}
                  onClick={() => setMarks((v) => !v)}
                >
                  <GameArt name="pin" size="1.35rem" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{hints}</TooltipContent>
            </Tooltip>
            {choices.length > 0 && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    data-invite=""
                    aria-label="找同事闲聊"
                    variant="outline"
                    size="sm"
                    surface="office-slot"
                  >
                    <GameArt name="chat" size="1.2rem" />
                    闲聊
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  data-yo-portal="offices"
                  data-yo-palette="chat"
                  className="max-w-xs"
                  onKeyDown={(event) => event.stopPropagation()}
                  onCloseAutoFocus={(event) => {
                    if (invitation.current) {
                      event.preventDefault()
                    }
                  }}
                >
                  {choices.map((id) => {
                    const person = room.people.get(id)?.person
                    if (!person) {
                      return null
                    }
                    const label = pawnLabel(person, actors)
                    return (
                      <DropdownMenuItem
                        key={id}
                        onSelect={() => {
                          invitation.current = true
                          room.meet(id, true)
                          invitation.current = room.chat === id
                        }}
                      >
                        <GameArt name={person.fairy ? 'fairy' : 'chat'} size={20} />
                        <span className="min-w-0 wrap-anywhere whitespace-normal">
                          听{label.short}说说
                        </span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {!calm && (action || screen.visitor) && (
              <Button variant="outline" surface="office-slot" size="sm" onClick={() => room.skip()}>
                <FastForward />
                跳过
              </Button>
            )}
          </div>
        )}
        {chat && <Conversation actor={chat} room={room} screen={screen} profile={data.onProfile} />}
      </section>
      {opened && (
        <RidingDialog
          stage={host}
          quiet={calm}
          companion={screen.companion}
          onClose={close}
          onPerson={source.onPerson}
        />
      )}
    </>
  )
}

export function PlayRoom(props: PlayRoomProps) {
  const key = JSON.stringify([props.roomKey, props.roomId, props.space?.revision])
  return <Stage key={key} data={props} />
}
export default PlayRoom
