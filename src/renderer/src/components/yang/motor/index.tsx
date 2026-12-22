import type { CSSProperties } from 'react'
import { cn } from '@/lib/class-names'
import { motorArt, seatHelmet, type MotorPart } from './atlas'

export { motorArt, seatHelmet, type MotorPart }

export type MotorArtProps = {
  part: MotorPart | 'display'
  width?: number | string
  title?: string
  className?: string
  style?: CSSProperties
}

// Button applies a 16px size to descendant SVGs without a size-* class.
function Sprite({ part }: { part: MotorPart }) {
  const { url, width, height, rect } = motorArt(part)
  return (
    <svg
      width="100%"
      height="100%"
      className="size-full"
      viewBox={rect.join(' ')}
      overflow="hidden"
    >
      <image href={url} width={width} height={height} />
    </svg>
  )
}

export function MotorArt({ part, width, title, className, style }: MotorArtProps) {
  const main = part === 'display' ? 'bike' : part
  const [, , w, h] = motorArt(main).rect
  const [x, y, helmetWidth, helmetHeight] = seatHelmet
  return (
    <svg
      className={cn(
        'ym-size-art pointer-events-none inline-block shrink-0 select-none align-middle',
        className
      )}
      viewBox={`0 0 ${w} ${h}`}
      width={width ?? (part === 'helmet' ? '1em' : '100%')}
      style={style}
      data-motor={part}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <Sprite part={main} />
      {part === 'display' && (
        <svg className="ym-size-seat" x={x} y={y} width={helmetWidth} height={helmetHeight}>
          <Sprite part="helmet" />
        </svg>
      )}
    </svg>
  )
}

export default MotorArt
