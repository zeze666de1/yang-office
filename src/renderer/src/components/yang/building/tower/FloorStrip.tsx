import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ZoomIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { bindTabStripContentResizeObservers } from '@/components/tab-bar/strip/tab-strip-content-resize-observers'
import { computeTabStripOverflowState } from '@/components/tab-bar/strip/tab-strip-scroll-metrics'
import type { floorsOf } from './floors'

type Props = {
  floor: ReturnType<typeof floorsOf>['floors'][number]
  here: boolean
  selected: boolean
  detail: boolean
  choose: (level: string) => void
  children: ReactNode
}

export function FloorStrip({ floor, here, selected, detail, choose, children }: Props) {
  const { label, code, area, doors } = floor
  const corridor = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const strip = corridor.current
    if (detail || !strip || typeof ResizeObserver === 'undefined') {
      return
    }
    return bindTabStripContentResizeObservers(strip, () => {
      setOverflow(computeTabStripOverflowState(strip).hasOverflow)
    })
  }, [detail])

  const more = !detail && overflow
  const offices =
    (doors.length === 5 || doors.length === 6) && doors.every(({ room }) => room.departmentId)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        surface="office-lift"
        title={`${label} · ${area} · ${selected ? '看全楼' : '放大这层'}`}
        aria-pressed={selected}
        aria-label={selected ? '返回全楼' : `放大${label}`}
        aria-description={more ? `还有房间在画面外，点开看全层 ${doors.length} 间` : undefined}
        data-here={here || undefined}
        data-overflow={more || undefined}
        onClick={() => choose(selected ? '' : label)}
      >
        <span aria-hidden className="ga-map-shaft yt-shaft" />
        <b>{code}</b>
        {here ? <span aria-hidden className="yt-cabin ga-map-cabin" /> : <ZoomIn />}
        <span className="yt-level">{more ? '看全层' : label}</span>
      </Button>
      <div
        className="yt-cut scrollbar-sleek"
        ref={corridor}
        data-doors={doors.length}
        data-offices={offices || undefined}
      >
        {doors.length ? children : <span className="self-center px-3">空楼层 · 可迁入办公室</span>}
      </div>
    </>
  )
}
