import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ZoomIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useNow } from '@/lib/window-activity/use-now'
import { GameArt } from '../illustration'
import { MotorArt } from '../motor'
import { MotorInlay } from '../motor/Inlay'
import { roomArt } from '../rooms/catalog'
import { useLifePreferences } from '../life/preferences'
import { useBuilding } from './preferences'
import { levels, type Place } from './places'
import { GameWings } from '../illustration/GameWings'
import { BuildingControls } from './tower/BuildingControls'
import { areas, floorsOf } from './tower/floors'
import { Residents, Visitor } from './tower/Residents'
import type { RoomView, TowerView } from './tower-state'
import '../illustration/tower.css'

type Props = {
  places: Place[]
  current: Place
  visit: (place: Place) => void
  unread: ReadonlySet<string>
  onTeam: () => void
  tower?: TowerView
}

export function RoomTile({ room }: { room: string }) {
  const { url, col, row } = roomArt(room)
  return (
    <span
      className="yo-postcard"
      data-row={row}
      aria-hidden
      style={{
        backgroundImage: `url("${url}")`,
        backgroundPosition: `${col * 100}% var(--yt-row, ${row * 100}%)`
      }}
    >
      {room === 'maintenance' && <MotorInlay scene="maintenance" />}
    </span>
  )
}

type DoorProps = Pick<Props, 'visit'> & {
  room: Place
  number: string
  here: boolean
  unread: boolean
  view?: RoomView
  detail: boolean
  turn: number
  talking: boolean
}

function Door({ room, number, here, view, visit, unread, detail, turn, talking }: DoorProps) {
  const people = view?.people ?? []
  const site = !!room.projectId
  const ref = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!detail && here) {
      ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [here, detail])
  const mail = people.some((p) => p.waiting) || (!view && unread)
  const siteSummary = site && !detail && !!view
  const showCount = siteSummary || people.length > 1
  const census = (
    <>
      {mail && (site || people.length !== 1) && <GameArt name="mail" size={18} title="有待答" />}
      {showCount && <span>{people.length} 人</span>}
      {showCount && !!view?.busy && <span data-busy>{view.busy} 忙</span>}
      {!!view?.fairies && (
        <span>
          <GameArt name="fairy" size={18} />
          {view.fairies}
        </span>
      )}
    </>
  )
  const label = [
    number,
    room.title,
    here && '所在地',
    mail && '有待答',
    showCount && view?.busy && `${view.busy} 位忙碌`,
    ...people.map(({ person, status, growth }) =>
      [person.name, status, growth?.mood].filter(Boolean).join(' · ')
    ),
    view?.fairies && `${view.fairies} 只精灵`,
    view?.headline,
    room.note
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Button
      type="button"
      variant="ghost"
      ref={ref}
      data-office-room={room.id}
      data-staffed={(!site && people.length > 0) || undefined}
      data-site={room.projectId ? true : undefined}
      data-lit={view?.busy ? true : undefined}
      surface="office-door"
      aria-current={here ? 'location' : undefined}
      aria-label={label}
      onClick={() => visit(room)}
      title={label}
    >
      <span className="yt-scene" aria-hidden>
        <GameWings roomKey={room.key} />
        <RoomTile room={room.key} />
      </span>
      <span aria-hidden className="ga-map-post yt-pillar" />
      <span className="absolute inset-x-2 top-0.5 flex items-start justify-between gap-1">
        <span className="yt-sign">
          {here && <GameArt name="pin" size={19} />}
          {room.projectId && !here && <GameArt name="flag" size={17} />}
          <b>{room.title}</b>
          {talking && <GameArt name="chat" className="yt-chat" size={17} />}
        </span>
        {!siteSummary && <span className="yt-census">{census}</span>}
      </span>
      {here && !site && !people.length && <Visitor />}
      {!site && !detail && !people.length && view?.headline && view.headline !== room.note && (
        <span className="yt-site-info">{view.headline}</span>
      )}
      {siteSummary && <span className="yt-site-info">{census}</span>}
      {!!people.length && (!site || detail) && (
        <Residents people={people} turn={turn} detail={detail} />
      )}
      {detail && (
        <span className="yt-brief">
          {number} · {site && '项目成员 · '}
          {people.length ? room.note : view?.headline || room.note}
        </span>
      )}
    </Button>
  )
}

export default function Directory({ places, current, visit, unread, onTeam, tower }: Props) {
  const [query, setQuery] = useState('')
  const [level, pickLevel] = useState('')
  const [manage, toggle] = useState(false)
  const [opened] = useState(() => Date.now())
  const { name, quick, motorDisplay } = useBuilding()
  const { quiet, tempo } = useLifePreferences()
  const term = query.trim().toLowerCase()
  const { floors, street, projects } = floorsOf(places, tower, term, level)
  const office = places.find((p) => p.key === 'boss')
  const location = current.projectId ? street : current.level
  const detail = !!(term || level)
  const changing =
    !detail &&
    floors.some((f) => f.doors.some((d) => !d.room.projectId && (d.view?.people.length ?? 0) > 1))
  const murmur = !quiet && !detail && tower?.murmur
  const now = useNow(4_000, changing)
  const turn = Math.max(0, Math.round((now - opened) / 4_000))

  function choose(next: string) {
    pickLevel(next)
    setQuery('')
    toggle(false)
  }

  return (
    <>
      <div className="yt-instruments">
        {tower && (
          <div className="yt-totals">
            <span>
              <GameArt name="people" size={23} />
              在岗 <b>{tower.people}</b>
            </span>
            <span>
              <GameArt name="work" size={22} />
              忙碌 <b>{tower.busy}</b>
            </span>
            <span>
              <GameArt name="fairy" size={24} />
              精灵 <b>{tower.fairies}</b>
            </span>
          </div>
        )}
        <label className="yt-search">
          <GameArt name="search" size={20} />
          <Input
            type="search"
            value={query}
            aria-label="找人、项目或房间"
            placeholder="找人、项目或房间"
            onChange={(e) => {
              setQuery(e.target.value)
              pickLevel('')
              toggle(false)
            }}
          />
        </label>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={manage}
          aria-label="管理和气氛"
          onClick={() => toggle(!manage)}
        >
          <GameArt name="settings" size={22} />
          <span>管理和气氛</span>
          <ChevronDown />
        </Button>
      </div>
      {manage && <BuildingControls onTeam={onTeam} />}
      <div
        className="yt-town ga-map-sky"
        data-detail={detail || undefined}
        data-calm={quick || tempo === 'calm' || undefined}
      >
        <div className="yt-rooftop">
          <span className="yt-roof ga-map-roof" aria-hidden />
          <div className="yt-location" data-talking={!!murmur || undefined}>
            <GameArt name="pin" size={21} />
            <span>
              {areas[location]?.[1] ?? location} · {current.title}
            </span>
          </div>
          <b className="yt-plaque" title={name}>
            <GameArt name="star" size={22} />
            <span>{name}</span>
            <GameArt name="star" size={22} />
          </b>
          {murmur && (
            <span className="yt-murmur" key={murmur.room} title={murmur.text}>
              <span>
                <b>{murmur.person}</b>
                {murmur.text}
              </span>
            </span>
          )}
        </div>
        <div
          key={term || level}
          className="yt-block scrollbar-sleek"
          data-single={floors.length === 1 || undefined}
          aria-label="楼层剖面"
        >
          {floors.map(({ label, code, area, doors }) => (
            <section className="yt-floor" data-floor={code} key={label} aria-label={label}>
              <span className="ga-map-beam yt-beam" aria-hidden />
              {code === 'B1' && !detail && <span className="ga-map-street yt-street" aria-hidden />}
              <Button
                type="button"
                variant="ghost"
                surface="office-lift"
                title={`${label} · ${area} · ${level === label ? '看全楼' : '放大这层'}`}
                aria-pressed={level === label}
                aria-label={level === label ? '返回全楼' : `放大${label}`}
                data-here={location === label || undefined}
                onClick={() => choose(level === label ? '' : label)}
              >
                <span aria-hidden className="ga-map-shaft yt-shaft" />
                <b>{code}</b>
                {location === label ? (
                  <span aria-hidden className="yt-cabin ga-map-cabin" />
                ) : (
                  <ZoomIn />
                )}
                <span className="yt-level">{label}</span>
              </Button>
              <div className="yt-cut scrollbar-sleek" data-doors={doors.length}>
                {doors.map(({ room, number, view }) => (
                  <Door
                    key={room.id}
                    room={room}
                    number={number}
                    view={view}
                    visit={visit}
                    here={current.id === room.id}
                    detail={detail}
                    turn={turn}
                    talking={!!murmur && murmur.room === room.id}
                    unread={room.seats.some((id) => unread.has(id))}
                  />
                ))}
              </div>
              {label === street && !detail && motorDisplay && office && (
                <Button
                  type="button"
                  variant="ghost"
                  surface="office-parking"
                  aria-label="去我的办公室看骑行藏品"
                  title="回我的办公室看看车和头盔"
                  onClick={() => visit(office)}
                >
                  <MotorArt part="street" width="100%" />
                </Button>
              )}
            </section>
          ))}
          {!floors.length && (
            <div className="yt-missing" role="status">
              没找到，试试人名、项目或房间名。
              <Button size="sm" onClick={() => choose('')}>
                看全楼
              </Button>
            </div>
          )}
        </div>
        <nav className="yt-controls scrollbar-sleek" aria-label="选楼层">
          <Button size="sm" variant="ghost" aria-pressed={!detail} onClick={() => choose('')}>
            <GameArt name="map" size={21} />
            全楼
          </Button>
          {levels
            .filter((l) => l !== '项目' && places.some((p) => p.level === l))
            .map((l) => (
              <Button
                size="sm"
                variant="ghost"
                key={l}
                aria-pressed={!term && level === l}
                onClick={() => choose(l)}
              >
                {l}
              </Button>
            ))}
          {!!projects && (
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={!term && level === '项目'}
              onClick={() => choose('项目')}
              aria-label="一楼项目街"
            >
              <GameArt name="flag" size={19} />
              <span>一楼</span>项目街 · {projects}
            </Button>
          )}
          <span>
            {term
              ? `找到 ${floors.reduce((n, f) => n + f.doors.length, 0)} 个房间`
              : '点楼层放大 · 点房间直达'}
          </span>
        </nav>
      </div>
    </>
  )
}
