import { GameArt } from '../illustration'
import { spriteSize, type Actor } from './cast'
import type { RoomScreen } from './screen'

function hand(a: Actor) {
  const [x, y] = a.foot
  const size = spriteSize(a)
  // Match the outstretched palm on offer.png and lap.png. The stage is 3:2,
  // so a horizontal reach of 30% of the body is 20% in stage coordinates.
  const fairy = a.person?.fairy
  const reach = fairy ? 0.13 : 0.2
  const height = fairy ? (a.sofa ? 0.58 : 0.44) : a.sofa ? 0.49 : 0.57
  return [x + (a.flipped ? -1 : 1) * size * reach, y - size * height]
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
  }
  return (
    <span className="yp-pass-object" style={style} data-passing={action.record.kind} aria-hidden>
      <GameArt name={action.record.kind === 'delivery' ? 'file' : 'mail'} size="100%" />
    </span>
  )
}
