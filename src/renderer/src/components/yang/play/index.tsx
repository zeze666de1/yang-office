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
import { Encounter } from './Encounter'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fallbackArt } from './cast'
import { useLifeMute } from '../life/preferences'
import { Pawn, Conversation } from './actors'
import { distance } from './floor'
import { ObjectSpot } from './ObjectSpot'
import { Handover } from './Handover'
import { animate } from './paint'
import { Room } from './room'
import { MotorBackdrop, RidingDialog, useRiding } from './RidingDialog'
import type { PlayRoomProps } from './types'
import './play.css'
import './motion.css'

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
  const driver = useRef<ReturnType<typeof animate> | undefined>(undefined)
  useLayoutEffect(() => {
    room.sync(data, calm, muted)
  }, [data, room, calm, muted])
  useLayoutEffect(() => {
    const target = host.current
    if (!target) {
      return
    }
    const mounted = animate(target, room)
    driver.current = mounted
    return () => {
      driver.current = undefined
      room.remember()
      mounted.dispose()
    }
  }, [room])
  useLayoutEffect(() => {
    driver.current?.sync()
  }, [room, screen])
  const { art, layout } = room
  const { actors, chat, camera, destination, action } = screen
  const paper: CSSProperties = {
    backgroundImage: `url("${art.url}")`,
    backgroundPosition: `${art.col * 100}% ${art.row * 100}%`,
    backgroundSize: `${art.columns * 100}% ${art.rows * 100}%`
  }
  const pan = (value: number) =>
    Math.max(100 - 100 * camera.zoom, Math.min(0, 50 - value * camera.zoom))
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
        <div className="yp-glow" style={paper} aria-hidden />
        <div className="yp-aperture">
          <div
            ref={host}
            className="yp-stage"
            onClickCapture={() => setMarks(false)}
            style={{
              ...paper,
              transform: `translate(${pan(camera.x)}%,${pan(camera.y)}%) scale(${camera.zoom})`
            }}
          >
            <MotorBackdrop maintenance={room.key === 'maintenance'} displayed={displayed} />
            <div className="yp-backup" aria-hidden>
              {actors.map((actor) => (
                <span
                  key={actor.person ? `actor:${actor.person.id}` : 'boss'}
                  data-play-figure=""
                  className="yp-figure"
                  data-fairy={!!actor.person?.fairy}
                  style={fallbackArt(actor)}
                />
              ))}
              {layout.foreground.map((layer) => (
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
              aria-label={data.rehearsal ? '返回演练起点' : layout.chair ? '出门回部门' : '出门'}
              onClick={() => room.exit()}
            >
              <GameArt
                name={data.rehearsal || layout.chair ? 'back' : 'lift'}
                size="clamp(22px, 4.2cqw, 42px)"
              />
              <span>{data.rehearsal ? '回起点' : '出门'}</span>
            </button>
          </div>
        </div>
        <Encounter screen={screen} />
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
  return <Stage key={JSON.stringify([props.roomKey, props.roomId])} data={props} />
}
export default PlayRoom
