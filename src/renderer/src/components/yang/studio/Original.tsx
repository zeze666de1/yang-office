import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { GameArt } from '../illustration'
import { roomArt } from '../rooms/catalog'
import { RoomLayers } from '../rooms/RoomLayers'
import { dimensions } from '../space/geometry'
import type { RoomPlan } from '../space'
import type { Mark } from './annotation'
import type { ChangeDraft } from './index'

type Point = Pick<Mark, 'x' | 'y'>

function point(event: PointerEvent): Point {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
  const clamp = (n: number) => Math.round(Math.max(0, Math.min(n, 100)))
  return {
    x: clamp(((event.clientX - left) / width) * 100),
    y: clamp(((event.clientY - top) / height) * 100)
  }
}
function region(a: Point, b: Point): Mark {
  const width = Math.abs(a.x - b.x) || 8
  const height = Math.abs(a.y - b.y) || 10
  return {
    x: Math.min(100 - width, Math.max(0, Math.round((a.x + b.x - width) / 2))),
    y: Math.min(100 - height, Math.max(0, Math.round((a.y + b.y - height) / 2))),
    width,
    height
  }
}

function Backdrop({ roomKey }: { roomKey: string }) {
  const { url, col, row } = roomArt(roomKey)
  return (
    <span
      className="ys-backdrop"
      style={{
        backgroundImage: `url("${url}")`,
        backgroundPosition: `${col * 100}% ${row * 100}%`
      }}
    />
  )
}

export type OriginalProps = {
  draft: ChangeDraft
  plan?: RoomPlan
  mark?: Mark
  setMark: (value?: Mark) => void
  picture?: string
  children?: ReactNode
}

export function Original({ draft, plan, picture, mark, setMark, children }: OriginalProps) {
  const { target, preview } = draft
  const piece = plan?.pieces.find((p) => p.instanceId === target.instanceId)
  const scene = !!piece || target.kind === 'room' || target.kind === 'furniture'
  const [image, measure] = useState<{ url: string; ratio: number }>()
  const ratio = image && image.url === picture ? image.ratio : undefined
  const needsImage = target.kind === 'delivery' || !!picture
  const missing =
    (!!target.instanceId && !!target.kindId && !piece) || (target.kind === 'appearance' && !preview)
  // Both pointer input and the saved outline use the same centered, contained image box.
  // Room layers keep their original full 3:2 coordinate system.
  const imageBox = ratio
    ? { width: `min(100%, ${100 * ratio}cqh)`, height: `min(100%, ${100 / ratio}cqw)` }
    : undefined
  const [drag, draw] = useState<Mark>()
  const start = useRef<Point | undefined>(undefined)
  const pin = drag ?? mark
  const x = piece?.x ?? target.x
  const y = piece ? piece.y - dimensions(piece).height / 2 : target.y
  const anchor = ratio ? { x: 50, y: 50 } : { x: x ?? 50, y: y ?? 50 }
  return (
    <section className="ys-original">
      <div className="ys-easel" data-picture={!!picture}>
        {scene && plan ? (
          <RoomLayers roomKey={plan.key} finish={plan} roomId={plan.id} />
        ) : (
          <Backdrop roomKey={scene && target.roomKey ? target.roomKey : 'design'} />
        )}
        {picture ? (
          <img
            className="ys-art"
            src={picture}
            alt={target.label}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
              if (naturalWidth && naturalHeight) {
                measure({ url: picture, ratio: naturalWidth / naturalHeight })
              }
            }}
          />
        ) : preview || !scene ? (
          <div className="ys-model">
            {preview ?? <GameArt name={target.kind === 'delivery' ? 'file' : 'design'} size={84} />}
          </div>
        ) : null}
        {scene && !missing && x != null && y != null && !pin && (
          <span className="ys-pin" style={{ left: `${x}%`, top: `${y}%` }}>
            <GameArt name="pin" size={22} />
          </span>
        )}
        <button
          type="button"
          className="ys-annotate"
          style={imageBox}
          disabled={missing || (needsImage && !ratio)}
          aria-label="圈出想改的位置，按回车定位，方向键微调"
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) {
              return
            }
            e.currentTarget.setPointerCapture(e.pointerId)
            start.current = point(e)
          }}
          onPointerMove={(e) => {
            if (start.current && e.isPrimary) {
              draw(region(start.current, point(e)))
            }
          }}
          onPointerUp={(e) => {
            if (start.current && e.isPrimary) {
              setMark(region(start.current, point(e)))
              start.current = undefined
              draw(undefined)
            }
          }}
          onLostPointerCapture={() => {
            draw(undefined)
            start.current = undefined
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              setMark(region(anchor, anchor))
            }
          }}
          onKeyDown={(e) => {
            const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
            const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
            if (dx || dy) {
              e.preventDefault()
              const rect = mark ?? region(anchor, anchor)
              setMark({
                ...rect,
                x: Math.max(0, Math.min(100 - rect.width, rect.x + dx * 2)),
                y: Math.max(0, Math.min(100 - rect.height, rect.y + dy * 2))
              })
            }
          }}
        >
          {pin && !missing && (!needsImage || ratio) && (
            <span
              className="ys-ring"
              style={{
                left: `${pin.x}%`,
                top: `${pin.y}%`,
                width: `${pin.width}%`,
                height: `${pin.height}%`
              }}
            />
          )}
        </button>
      </div>
      <div className="ys-caption">
        <div className="ys-row">
          <GameArt name="pen" size={21} />
          {missing || (needsImage && !ratio) ? (
            <span>原图未显示，可用文字说明修改位置</span>
          ) : mark ? (
            <Button size="sm" variant="outline" onClick={() => setMark()}>
              清除圈选
            </Button>
          ) : (
            <span>点一下或拖动，圈出要改的位置</span>
          )}
        </div>
        {children}
      </div>
    </section>
  )
}
