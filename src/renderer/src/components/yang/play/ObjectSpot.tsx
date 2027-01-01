import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { useKeepFloatingTerminalTriggerClear } from '@/components/floating-terminal/trigger/floating-terminal-trigger-keep-clear'
import { GameArt } from '../illustration'
import type { RoomLayer } from '../rooms/module-types'
import { props } from '../rooms/parts'
import { chair } from '../space/geometry'
import { ChangeMenu, openChange, openLayout } from '../studio'
import { spotTarget } from '../studio/targets'
import { distance } from './floor'
import { imagePreview, type Fixture } from './furniture'
import { ridingCollection } from './riding'
import type { Room } from './room'

const icons = {
  art: 'image',
  mail: 'mail',
  file: 'file',
  book: 'book',
  project: 'project',
  tool: 'tool'
} as const

// At fractional zoom Chromium can retarget just the contextmenu to a nearby pawn.
function trackObjectMenu(down: ReactPointerEvent<HTMLButtonElement>) {
  if (down.pointerType !== 'mouse' || down.button !== 2) {
    return
  }
  const { currentTarget: button, clientX, clientY, pointerId } = down
  const gesture = new AbortController()
  const options = { signal: gesture.signal }
  const cancel = () => gesture.abort()

  function track(event: PointerEvent) {
    if (
      event.pointerId !== pointerId ||
      Math.hypot(event.clientX - clientX, event.clientY - clientY) > 4
    ) {
      cancel()
      return
    }
    if (event.type !== 'pointerup') {
      return
    }
    cancel()
    const room = button.closest<HTMLElement>('.yp-room')
    if (event.button === 2 && room) {
      room.addEventListener('contextmenu', recover, { capture: true, once: true })
      window.setTimeout(() => room.removeEventListener('contextmenu', recover, true), 0)
    }

    function recover(menu: MouseEvent) {
      if (
        menu.button !== 2 ||
        menu.defaultPrevented ||
        !(menu.target instanceof Element && menu.target.closest('.yp-pawn')) ||
        Math.abs(menu.clientX - event.clientX) > 1 ||
        Math.abs(menu.clientY - event.clientY) > 1 ||
        !button.contains(button.ownerDocument.elementFromPoint(event.clientX, event.clientY))
      ) {
        return
      }
      menu.preventDefault()
      menu.stopPropagation()
      button.dispatchEvent(new MouseEvent('contextmenu', menu))
    }
  }

  button.addEventListener('pointerdown', cancel, options)
  button.addEventListener('pointerleave', cancel, options)
  button.addEventListener('pointercancel', cancel, options)
  button.addEventListener('pointermove', track, options)
  button.addEventListener('pointerup', track, options)
}

// The cutouts depend on both original atlas frames. Custom artwork can fill the gaps.
function deskCut(spot: Fixture, layers: readonly RoomLayer[] | undefined) {
  const piece = spot.piece
  if (!piece?.parentId || !layers) {
    return
  }
  const kind = piece.kindId
  if (kind !== 'lamp' && kind !== 'cup' && kind !== 'captain-chair') {
    return
  }
  const child = layers.find((layer) => layer.id === piece.instanceId)
  const desk = layers.find((layer) => layer.id === piece.parentId)
  if (child?.rect !== props[kind].rect || desk?.rect !== props.desk.rect) {
    return
  }
  const [x, y, w, h] = spot.zone
  const top = kind === 'captain-chair' ? y + 0.92 * h : y
  if (
    x >= desk.x &&
    x + w <= desk.x + desk.width &&
    top >= desk.y &&
    y + h <= desk.y + desk.height
  ) {
    // Only the central 12–88% of the stock desktop is opaque from 2–50% down.
    // Keep the exposed backrest and leave the label and focus ring on the full button.
    if (
      kind === 'captain-chair' &&
      child.depth < desk.depth &&
      x >= desk.x + desk.width * 0.12 &&
      x + w <= desk.x + desk.width * 0.88 &&
      y < desk.y &&
      y + h <= desk.y + desk.height * 0.5
    ) {
      const cover = (y + h - desk.y - desk.height * 0.02) / h
      if (cover > 0.08 && cover <= 0.5) {
        return { kind, style: { '--yp-desk-cover': `inset(0 0 ${cover * 100}% 0)` } }
      }
    }
    return { kind }
  }
  return undefined
}

export function ObjectSpot({
  spot,
  room,
  active,
  layers
}: {
  spot: Fixture
  room: Room
  active: boolean
  layers?: readonly RoomLayer[]
}) {
  const { item, zone, id, label } = spot
  const [x, y, w, h] = zone
  const clearance = useRef<HTMLSpanElement>(null)
  const anchor = spot.piece ? room.space?.anchors.get(spot.piece.instanceId) : id
  const shelf = room.key.startsWith('director-') && anchor === 'files'
  // A paused room is inert and skipped by measurement. Re-register its shelf on resume.
  useKeepFloatingTerminalTriggerClear(clearance, shelf && !room.paused)
  const collection = id === ridingCollection.id
  const src = imagePreview(item?.image)
  const icon = item?.kind === 'art' && !src ? 'file' : item ? icons[item.kind] : 'spark'
  const extension =
    item?.kind === 'art' && !src && /\.[a-z0-9]{1,5}$/i.test(label)
      ? label.split('.').at(-1)?.toUpperCase()
      : undefined
  const target = spotTarget(room, spot, room.space?.revision)
  // A saved project marker can sit on top of the room's board hit zone. Keep
  // both native actions reachable by moving only the small marker hit target
  // to the edge when it overlaps a static fixture.
  const projectOverlapsStatic =
    item?.kind === 'project' &&
    room.fixtures.some((other) => {
      if (other.id === id || other.item) {
        return false
      }
      const [ox, oy, ow, oh] = other.zone
      return x < ox + ow && x + w > ox && y < oy + oh && y + h > oy
    })
  const range = distance(spot.stand, room.boss.foot)
  const nearby =
    !room.boss.path.length &&
    !room.action &&
    range <= 9 &&
    room.fixtures.find((s) => distance(s.stand, room.boss.foot) <= range) === spot &&
    !room.fixtures.some((s) => distance(s.stand, room.boss.foot) < range)
  const options = {
    onChoose: spot.piece ? () => openLayout(spot.piece?.instanceId) : undefined
  }
  const cut = room.key.startsWith('director-') ? deskCut(spot, layers) : undefined
  const object = (
    <button
      type="button"
      className="yp-object"
      data-item={collection ? undefined : item?.kind}
      data-collection={collection ? 'motor' : undefined}
      data-binding={
        item?.kind === 'book' ? (id.startsWith('archive/mark/') ? 'source' : 'copy') : undefined
      }
      data-spot={id}
      data-project-board={room.key === 'project' && anchor === 'board' ? '' : undefined}
      data-desk-cut={cut?.kind}
      data-mirrored={spot.piece?.flipX || undefined}
      data-plant={spot.piece?.kindId === 'plant' || undefined}
      onPointerDown={spot.piece ? trackObjectMenu : undefined}
      data-parent={spot.piece && !chair(spot.piece) ? spot.piece.parentId : undefined}
      data-side={x + w / 2 < 18 ? 'left' : x + w / 2 > 82 ? 'right' : 'center'}
      data-low={y + h / 2 > 65}
      data-active={active}
      style={{
        ...cut?.style,
        left: `${x}%`,
        top: `${y}%`,
        width: `${w}%`,
        height: `${h}%`,
        transform: projectOverlapsStatic ? 'translateX(120%)' : undefined
      }}
      aria-label={collection ? '走近红色杜卡迪 SFV4，看看车和头盔' : label}
      onClick={() => room.use(id)}
    >
      {/* Include headroom for the crown at the cabinet without enlarging its hit area. */}
      {shelf && (
        <span
          aria-hidden
          ref={clearance}
          className="pointer-events-none absolute inset-x-0 -top-1/3 bottom-0"
        />
      )}
      {!collection && !spot.piece && (
        <span className="yp-icon" aria-hidden>
          <GameArt name={icon} />
          {extension && <span>{extension}</span>}
          {src && (
            <img
              src={src}
              alt=""
              draggable={false}
              onError={(e) => {
                e.currentTarget.hidden = true
              }}
              key={src}
            />
          )}
          {item?.count != null && item.count > 0 && <span>{item.count}</span>}
        </span>
      )}
      <span className="yp-tag">{label}</span>
    </button>
  )
  return (
    <>
      <ChangeMenu target={target} {...options}>
        {object}
      </ChangeMenu>
      {nearby && (
        <button
          type="button"
          className="ys-near ga-button"
          aria-label={`改这里 · ${label}`}
          style={{
            left: `${Math.min(90, Math.max(10, x + w / 2))}%`,
            top: `${y < 12 ? y + h + 6 : y - 5}%`
          }}
          onClick={() => openChange(target, options)}
        >
          <GameArt name="pen" size={20} />
          改这里
        </button>
      )}
    </>
  )
}
