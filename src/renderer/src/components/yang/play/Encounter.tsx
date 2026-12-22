import { useState } from 'react'
import {
  portraitArt,
  type PortraitMood,
  type ExpressionArt,
  type ExpressionKey
} from '../expressions'
import { stateOf } from '../scene/layout'
import { fairyFilter } from '../growth/wardrobe'
import { fallbackArt, type Actor } from './cast'
import { identityFor, sheetStyle } from './performance'
import type { RoomScreen } from './screen'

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
  return stateOf(p?.status) === 'busy' ? 'work' : 'speak'
}

export function Face({ actor, mood }: { actor: Actor; mood?: PortraitMood }) {
  const [loaded, setLoaded] = useState<{ key: ExpressionKey; sheet: ExpressionArt }>()
  const chosen = mood ?? expression(actor)
  const key = identityFor(actor)
  const sheet = portraitArt(key, chosen)
  const prior = loaded?.key === key ? loaded.sheet : undefined
  const ready = prior?.url === sheet.url
  const visible = ready ? sheet : prior
  return (
    <span
      className="yp-portrait"
      data-face-art={key}
      data-mood={chosen}
      aria-hidden
      style={{
        ...(visible ? sheetStyle(visible) : fallbackArt(actor)),
        filter: key === 'fairy' ? fairyFilter(actor.person?.uniform?.hue) : undefined
      }}
    >
      {!ready && (
        <img
          hidden
          alt=""
          src={sheet.url}
          key={sheet.url}
          onLoad={() => setLoaded({ key, sheet })}
        />
      )}
    </span>
  )
}

export function Encounter({ screen }: { screen: RoomScreen }) {
  const { target, actors, chat, holding } = screen
  if (!target || chat) {
    return null
  }
  const staff = actors.find((a) => a.person?.id === target)
  if (!staff?.person) {
    return null
  }
  const person = staff.person
  return (
    <div className="yp-encounter ga-bar" aria-hidden data-met={holding}>
      <Face actor={staff} />
      <strong>{person.name}</strong>
      <Face actor={actors[0]} mood="listen" />
    </div>
  )
}
