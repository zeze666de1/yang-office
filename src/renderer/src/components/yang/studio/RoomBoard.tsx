import { useRef, useState, type PointerEvent } from 'react'
import { GameArt } from '../illustration'
import { pieceKinds } from '../rooms/modules'
import { PieceIcon, RoomLayers } from '../rooms/RoomLayers'
import { dimensions, table } from '../space/geometry'
import type { Piece, RoomPlan, SpaceEdit } from '../space'

export const pieceName = (id: string) => pieceKinds.find((k) => k.id === id)?.label ?? id

type Hand = { id: number; startX: number; startY: number; piece: Piece }
type Point = { x: number; y: number }
type Props = {
  plan: RoomPlan
  selected?: Piece
  choose: (id?: string, reveal?: boolean) => void
  stage: (edit: SpaceEdit) => boolean
}

function frame(piece: Piece) {
  const { width, height } = dimensions(piece)
  return {
    left: `${piece.x - width / 2}%`,
    top: `${piece.y - height}%`,
    width: `${width}%`,
    height: `${height}%`
  }
}

export function RoomBoard({ plan, selected, choose, stage }: Props) {
  const finger = useRef<Hand | undefined>(undefined)
  const board = useRef<HTMLDivElement>(null)
  const [ghost, move] = useState<Point>()
  function position(e: PointerEvent, anchor?: Hand) {
    const box = board.current!.getBoundingClientRect()
    const x = anchor
      ? anchor.piece.x + ((e.clientX - anchor.startX) * 100) / box.width
      : ((e.clientX - box.left) * 100) / box.width
    const y = anchor
      ? anchor.piece.y + ((e.clientY - anchor.startY) * 100) / box.height
      : ((e.clientY - box.top) * 100) / box.height
    return { x: Math.round(x), y: Math.round(y) }
  }
  function drop(piece: Piece, { x, y }: Point) {
    const parent =
      dimensions(piece).mount === 'table'
        ? plan.pieces.find(
            (p) =>
              table(p) &&
              Math.abs(p.x - x) <= dimensions(p).width / 2 &&
              y <= p.y &&
              y >= p.y - dimensions(p).height
          )
        : undefined
    stage({
      type: 'move',
      room: { id: plan.id, key: plan.key },
      instanceId: piece.instanceId,
      parentId: parent?.instanceId,
      x,
      y
    })
  }
  function cancel() {
    finger.current = undefined
    move(undefined)
  }
  return (
    <div
      className="ys-board"
      ref={board}
      role="group"
      aria-label="布置预览，选中后方向键移动，按住 Shift 每次移五格"
      onPointerMove={(e) => {
        const hand = finger.current
        if (
          hand?.id === e.pointerId &&
          Math.hypot(e.clientX - hand.startX, e.clientY - hand.startY) > 4
        ) {
          move(position(e, hand))
        }
      }}
      onPointerUp={(e) => {
        const hand = finger.current
        if (hand?.id === e.pointerId) {
          if (ghost) {
            drop(hand.piece, position(e, hand))
          }
          cancel()
        } else if (selected && e.target === e.currentTarget && e.button === 0) {
          drop(selected, position(e))
        }
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && (finger.current || selected)) {
          e.preventDefault()
          cancel()
          choose()
        }
      }}
    >
      <RoomLayers roomKey={plan.key} finish={plan} />
      {plan.pieces.map((piece, index) => {
        const { instanceId, kindId } = piece
        const active = selected?.instanceId === instanceId
        const { mount } = dimensions(piece)
        const layer = mount === 'rug' ? 1 : mount === 'table' ? 300 : Math.round(piece.y * 2)
        return (
          <button
            key={instanceId}
            type="button"
            className="ys-pick"
            aria-label={`${pieceName(kindId)} · ${index + 1}`}
            title={pieceName(kindId)}
            aria-pressed={active}
            style={{ ...frame(piece), zIndex: 12000 + layer }}
            onClick={() => choose(instanceId)}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) {
                return
              }
              // Scrolling before the touch click can send it to a control that moved under it.
              choose(instanceId, false)
              e.currentTarget.setPointerCapture(e.pointerId)
              finger.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, piece }
            }}
            onKeyDown={(e) => {
              const stride = e.shiftKey ? 5 : 1
              const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
              const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
              if (dx || dy) {
                e.preventDefault()
                choose(instanceId)
                drop(piece, { x: piece.x + dx * stride, y: piece.y + dy * stride })
              }
            }}
          >
            {active && <GameArt name="pin" size={23} />}
          </button>
        )
      })}
      {ghost && selected && (
        <span className="ys-ghost" style={frame({ ...selected, ...ghost })}>
          <PieceIcon kindId={selected.kindId} style={{ width: '100%', height: '100%' }} />
        </span>
      )}
    </div>
  )
}
