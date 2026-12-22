import panel from '../../../../../../resources/yang/interface/panel.png'
import plaque from '../../../../../../resources/yang/interface/input.png'
import { gameArtFrames } from '../illustration/atlas'
import type { CrewRect } from '../rooms/crew'
import { MotorArt } from './index'

type Case = { backing: CrewRect; art: CrewRect; part: 'helmet' | 'bike' }

// The repair room uses one 768 × 512 quadrant. Legacy scenes use the full sheet.
const cases: Record<'maintenance' | 'hq' | 'desk' | 'workshop', Case[]> = {
  maintenance: [
    { backing: [474, 46, 205, 118], art: [508, 53, 137, 108], part: 'bike' },
    { backing: [676, 69, 52, 53], art: [681, 75, 42, 40], part: 'helmet' }
  ],
  hq: [
    { backing: [945, 782, 220, 124], art: [983, 789, 144, 113], part: 'bike' },
    { backing: [860, 818, 58, 49], art: [867, 822, 44, 41], part: 'helmet' }
  ],
  desk: [{ backing: [1126, 383, 117, 113], art: [1134, 393, 102, 95], part: 'helmet' }],
  workshop: [{ backing: [1461, 99, 85, 82], art: [1466, 109, 67, 63], part: 'helmet' }]
}

export type MotorScene = keyof typeof cases

function Glint({ x, y }: { x: number; y: number }) {
  const { rect, url, width, height } = gameArtFrames.star
  return (
    <svg
      x={x}
      y={y}
      width={15}
      height={15}
      className="ym-size-star"
      viewBox={rect.join(' ')}
      overflow="hidden"
    >
      <image href={url} width={width} height={height} />
    </svg>
  )
}

export function MotorInlay({ scene }: { scene: MotorScene }) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full select-none"
      viewBox={scene === 'maintenance' ? '0 0 768 512' : '0 0 1536 1024'}
      preserveAspectRatio="none"
      overflow="hidden"
      aria-hidden
      focusable="false"
    >
      {cases[scene].map(({ backing, art, part }) => (
        <g key={part}>
          <image
            href={part === 'bike' ? plaque : panel}
            x={backing[0]}
            y={backing[1]}
            width={backing[2]}
            height={backing[3]}
            preserveAspectRatio="none"
          />
          {part === 'bike' && (
            <>
              <Glint x={backing[0] + 15} y={backing[1] + 20} />
              <Glint x={backing[0] + backing[2] - 30} y={backing[1] + 20} />
            </>
          )}
          <svg x={art[0]} y={art[1]} width={art[2]} height={art[3]} className="ym-size-case">
            <MotorArt
              part={part}
              className="drop-shadow-sm"
              width="100%"
              style={{ height: '100%' }}
            />
          </svg>
        </g>
      ))}
    </svg>
  )
}
