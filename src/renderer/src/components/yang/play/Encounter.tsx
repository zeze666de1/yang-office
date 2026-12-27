import { useSyncExternalStore } from 'react'
import { actionArt, type PortraitMood } from '../expressions'
import { stateOf } from '../scene/layout'
import { fairyFilter } from '../growth/wardrobe'
import { actorFigure, type Actor } from './cast'
import { pawnLabel } from './labels'
import { fairyLetter, identityFor, sheetStyle, wings } from './performance'
import { expressionClock } from './figure'
import type { Room } from './room'
import type { RoomScreen } from './screen'
import { FigureCanvas } from '../expressions/Figure'

function expression(actor: Actor): PortraitMood {
  const p = actor.person
  if (['offline', 'unknown', 'inactive', 'paused', 'disabled'].includes(p?.status ?? '')) {
    return 'listen'
  }
  if (p?.handoff?.kind === 'request' || stateOf(p?.status) === 'blocked') {
    return 'puzzled'
  }
  if (!p?.handoff && stateOf(p?.status) === 'idle' && /喜|开心|雀跃|兴奋/.test(p?.mood ?? '')) {
    return 'happy'
  }
  return stateOf(p?.status) === 'busy' ? 'work' : 'listen'
}

export function Face({ actor, mood, room }: { actor: Actor; mood?: PortraitMood; room?: Room }) {
  const chosen = mood ?? expression(actor)
  const key = identityFor(actor)
  const uniform = actor.person?.uniform
  const source = actor.person ? room?.people.get(actor.person.id) : room?.boss
  const clock = expressionClock(source)
  const frame = useSyncExternalStore(clock.subscribe, clock.snapshot)
  const art = key === 'fairy' ? (fairyLetter(frame.visit) ?? wings[frame.wing]) : actionArt(key, 0)
  const fallback = (
    <span
      className="absolute inset-0"
      style={{
        ...sheetStyle(art),
        filter: key === 'fairy' ? fairyFilter(uniform?.hue) : undefined
      }}
    />
  )
  return (
    <span className="yp-portrait" data-face-art={key} data-mood={chosen} aria-hidden>
      {key === 'fairy' ? (
        fallback
      ) : (
        <FigureCanvas
          figure={actorFigure(actor)}
          pose={{
            motion: chosen === 'speak' ? 'speak' : 'listen',
            mood: chosen,
            close: true,
            blink: frame.blink,
            inhale: frame.inhale,
            speak: frame.speak
          }}
          play={!source}
          devicePixels
          fallback={fallback}
        />
      )}
    </span>
  )
}

export function Encounter({ screen, room }: { screen: RoomScreen; room?: Room }) {
  const { target, actors, chat, holding } = screen
  if (!target || chat) {
    return null
  }
  const staff = actors.find((a) => a.person?.id === target)
  if (!staff?.person) {
    return null
  }
  return (
    <div className="yp-encounter ga-bar" aria-hidden data-met={holding}>
      <Face actor={staff} room={room} />
      <strong>{pawnLabel(staff.person, actors).short}</strong>
      <Face actor={actors[0]} mood="listen" room={room} />
    </div>
  )
}
