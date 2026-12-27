import { badgeName } from '../../company/badges'
import { actionArt } from '../../expressions'
import { FigureCanvas } from '../../expressions/Figure'
import { fairyFilter } from '../../growth/wardrobe'
import { accessories } from '../../growth/Portrait'
import { GameArt } from '../../illustration'
import { canBanter } from '../../life/stories'
import { actorFigure, makeActor, staffAppearance } from '../../play/cast'
import { identityFor, sheetStyle } from '../../play/performance'
import type { TowerPerson as Resident } from '../tower-state'

export function Visitor() {
  return (
    <span aria-hidden className="yt-actor yt-owner">
      <FigureCanvas
        figure={actorFigure()}
        pose={{ motion: 'idle' }}
        fallback={<span className="yt-pose" style={sheetStyle(actionArt('boss', 0))} />}
      />
    </span>
  )
}

function Figure({ resident }: { resident: Resident }) {
  const { person, growth, busy, fairy, waiting } = resident
  const actor = makeActor([0, 0], { ...person, ...staffAppearance(person, growth), fairy })
  const key = identityFor(actor)
  const pose = (frame: 0 | 1 | 2) => ({
    ...sheetStyle(actionArt(key, frame)),
    filter: fairy ? fairyFilter(growth?.uniform?.hue) : undefined
  })
  const signal = waiting ? 'mail' : busy ? 'pen' : growth?.uniform?.duty
  const Pin = accessories.find(([id]) => id === growth?.accessory)?.[2]
  return (
    <span className="yt-actor" aria-hidden data-figure={key}>
      {fairy ? (
        <span className="yt-pose" style={pose(0)} />
      ) : (
        <FigureCanvas
          figure={actorFigure(actor)}
          pose={{
            motion: busy && !waiting ? 'work' : 'idle',
            beat: busy ? 1 : 0,
            mood: waiting ? 'puzzled' : busy ? 'work' : 'listen'
          }}
          fallback={<span className="yt-pose" style={pose(0)} />}
        />
      )}
      {fairy && busy && !waiting && (
        <>
          <span className="yt-pose" style={pose(1)} />
          <span className="yt-pose" style={pose(2)} />
        </>
      )}
      {fairy && Pin && <Pin className="absolute top-0 left-0 size-1/3" />}
      {signal && <GameArt className="yt-signal" name={signal} />}
    </span>
  )
}

function ResidentTag({ resident }: { resident: Resident }) {
  const { person, growth, busy, fairy, waiting, status } = resident
  const name = badgeName(person)
  const mood = !waiting &&
    !(busy && canBanter(person)) &&
    growth?.mood &&
    growth.mood !== status && <span className="yt-mood">{growth.mood}</span>
  return (
    <span
      className="yt-resident"
      data-mode={waiting ? 'waiting' : busy ? 'busy' : 'idle'}
      data-fairy={fairy || undefined}
    >
      <Figure resident={resident} />
      <span className="yt-caption" data-long={name.length > 5 || undefined}>
        <span className="yt-line" data-has-mood={(busy && !!mood) || undefined}>
          <b>{name}</b>
          {busy && mood}
        </span>
        <span className="yt-status">
          <span>{status}</span>
          {!busy && mood}
        </span>
      </span>
    </span>
  )
}

function priority({ person, waiting, busy }: Resident) {
  if (waiting) {
    return 3
  }
  if (busy) {
    return 2
  }
  return canBanter(person) ? 0 : 1
}

export function Residents({
  people,
  detail,
  turn
}: {
  people: Resident[]
  detail: boolean
  turn: number
}) {
  const ordered = [...people].sort((a, b) => priority(b) - priority(a))
  // Rotate only between peers with the same urgency. Opening the floor still shows everyone.
  const focus = ordered.filter((resident) => priority(resident) === priority(ordered[0]))
  const visible = detail ? ordered : [focus[turn % focus.length]]
  return (
    <span className="yt-cast">
      {visible.map((resident) => (
        <ResidentTag key={resident.person.id} resident={resident} />
      ))}
      {!detail && people.length > 1 && (
        <span className="yt-others" aria-hidden>
          {ordered
            .filter((p) => p !== visible[0])
            .slice(0, 2)
            .map((resident) => (
              <Figure key={resident.person.id} resident={resident} />
            ))}
        </span>
      )}
    </span>
  )
}
