import { GameArt } from '../illustration'
import { spriteSize, type Actor } from './cast'
import type { RoomScreen } from './screen'
import type { CSSProperties } from 'react'

function hand(a: Actor) {
  const [x, y] = a.foot
  const size = spriteSize(a)
  return [x + (a.flipped ? -1 : 1) * size * 0.14, y - size * (a.person?.fairy ? 0.55 : 0.41)]
}

// Positions and motion use stage percentages so the prop follows the same lens as both actors.
export function Handover({ screen }: { screen: RoomScreen }) {
  const { actors, holding, action } = screen
  if (!holding || action?.kind !== 'handoff') {
    return null
  }
  const giver = actors.find((a) => a.person?.id === action.id)
  if (!giver) {
    return null
  }
  const [x, y] = hand(giver)
  const [cx, cy] = hand(actors[0])
  const style = {
    left: `${x}%`,
    top: `${y}%`,
    '--to-x': `${cx}%`,
    '--to-y': `${cy}%`,
    '--mid-x': `${(x + cx) / 2}%`,
    '--mid-y': `${(y + cy) / 2 - 3}%`
  } as CSSProperties
  return (
    <span className="yp-pass-object" style={style} data-passing={action.record.kind} aria-hidden>
      <GameArt name={action.record.kind === 'delivery' ? 'file' : 'mail'} size="100%" />
    </span>
  )
}
