import { actionArt } from '../../expressions'
import { avatarFor } from '../../growth/profile'
import { GameArt } from '../../illustration'
import { makeActor } from '../../play/cast'
import { identityFor, sheetStyle } from '../../play/performance'
import type { TowerPerson as Resident } from '../tower-state'

export function Visitor() {
  return <span aria-hidden className="yt-actor yt-owner" style={sheetStyle(actionArt('boss', 0))} />
}

function Figure({ resident }: { resident: Resident }) {
  const { person, growth, busy, fairy, waiting } = resident
  const key = identityFor(
    makeActor([0, 0], {
      ...person,
      department: person.departmentId === 'works' ? '工务' : person.department,
      avatar: growth?.avatar ?? avatarFor(person),
      fairy
    })
  )
  return (
    <span className="yt-actor" aria-hidden data-figure={key}>
      <span className="yt-pose" style={sheetStyle(actionArt(key, 0))} />
      {busy && !waiting && (
        <>
          <span className="yt-pose" style={sheetStyle(actionArt(key, 1))} />
          <span className="yt-pose" style={sheetStyle(actionArt(key, 2))} />
        </>
      )}
      {(waiting || busy) && <GameArt className="yt-signal" name={waiting ? 'mail' : 'pen'} />}
    </span>
  )
}

function ResidentTag({ resident }: { resident: Resident }) {
  const { person, growth, busy, fairy, waiting, status } = resident
  const mood = growth?.mood && growth.mood !== status && (
    <span className="yt-mood">{growth.mood}</span>
  )
  return (
    <span
      className="yt-resident"
      data-mode={waiting ? 'waiting' : busy ? 'busy' : 'idle'}
      data-fairy={fairy || undefined}
    >
      <Figure resident={resident} />
      <span className="yt-caption" data-long={person.name.length > 5 || undefined}>
        <span className="yt-line">
          <b>{person.name}</b>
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

export function Residents({
  people,
  detail,
  turn
}: {
  people: Resident[]
  detail: boolean
  turn: number
}) {
  const ordered = [...people].sort(
    (a, b) => Number(b.waiting) - Number(a.waiting) || Number(b.busy) - Number(a.busy)
  )
  const visible = detail ? ordered : [ordered[turn % ordered.length]]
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
