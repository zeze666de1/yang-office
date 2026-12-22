import { useEffect, useState } from 'react'
import { GameArt } from '../illustration'
import { Face } from './Encounter'
import { Button } from '@/components/ui/button'
import { accessories, growthPortraitArt } from '../growth/Portrait'
import { voice } from '../life/stories'
import { staffCaption } from './staff-caption'
import { stateOf } from '../scene/layout'
import { aside, type Actor } from './cast'
import type { Room } from './room'
import type { RoomScreen } from './screen'

type ActorProps = {
  actor: Actor
  room: Room
  screen: RoomScreen
  profile?: (id: string) => void
}

const OwnerCrown = accessories.find(([id]) => id === 'crown')?.[2]

export function Pawn({ actor, room, screen, profile }: ActorProps) {
  const person = actor.person
  if (!person) {
    return (
      <div className="yp-pawn yp-player" data-play-pawn="player" aria-label="老板">
        <span className="yp-compass" aria-hidden />
        {OwnerCrown && <OwnerCrown className="yp-crown" />}
      </div>
    )
  }
  if (actor.visitor === 'leave') {
    return <div className="yp-pawn" data-play-pawn="leaving" aria-hidden />
  }
  const { text, detail: activity, request, delivery } = staffCaption(person)
  const { decoration } = growthPortraitArt({ person })
  const work = person.bubble?.trim()
  const smallTalk = screen.speech === person.id && !screen.target ? aside(person) : undefined
  const Decoration = accessories.find(([id]) => id === person.accessory)?.[2]
  const meet = () => room.meet(person.id)
  const isVisitor = !!actor.visitor
  const knock = actor.visitor === 'knock'
  const doc = person.handoff?.kind === 'delivery' ? 'file' : 'mail'
  const detail = stateOf(person.status)

  return (
    <div
      className="yp-pawn"
      data-play-pawn="staff"
      data-kind={person.fairy ? 'fairy' : 'staff'}
      data-state={detail}
      data-guest={actor.visitor}
      data-document={person.handoff?.kind}
      data-aimed={screen.target === person.id}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') {
          room.hover(person.id)
        }
      }}
      onPointerLeave={() => {
        room.hover()
      }}
    >
      {Decoration && <Decoration className="yp-hat" aria-hidden />}
      {person.fairy && <GameArt name="spark" className="yp-dust" />}
      <button
        type="button"
        className="yp-hit"
        aria-label={`走近${person.name}说话 · ${activity}`}
        onClick={meet}
      >
        {person.equipment && <GameArt name="tool" className="yp-tool" />}
        <span className="yp-state">
          <GameArt name={decoration} />
        </span>
      </button>
      <button
        type="button"
        className="yp-name"
        aria-label={profile ? `查看${person.name}的工牌 · ${activity}` : `找${person.name}说话`}
        onClick={() => {
          if (profile) {
            room.cancel()
            profile(person.id)
          } else {
            meet()
          }
        }}
      >
        {person.fairy && <GameArt name="fairy" />}
        <span className="yp-person-name">{person.name}</span>
        <span
          className="yp-brief"
          data-request={request || undefined}
          data-file={!!delivery || undefined}
        >
          {delivery && <GameArt name="file" />}
          <span>{text}</span>
        </span>
      </button>
      <span className="yp-caption">{activity}</span>
      {work || knock ? (
        <button
          type="button"
          className="yp-speech ga-scroll yp-letter"
          data-knock={knock}
          aria-label={work ? `${person.name} · ${work}` : `接待${person.name}`}
          onClick={() => (work ? room.handleBubble(person.id) : meet())}
        >
          <GameArt name={knock ? 'bell' : doc} />
          <span>{knock ? '笃、笃' : work}</span>
        </button>
      ) : smallTalk ? (
        <button
          type="button"
          className="yp-speech ga-scroll yp-banter"
          aria-label={`听${person.name}说说 · ${smallTalk}`}
          onClick={() => room.meet(person.id, true)}
        >
          <span>{smallTalk}</span>
        </button>
      ) : null}
      {isVisitor && work && !knock && (
        <button
          type="button"
          className="yp-envelope"
          aria-label={`接过${person.name}的${person.handoff?.kind === 'delivery' ? '交件' : '信'}`}
          onClick={() => room.handleBubble(person.id)}
        >
          <GameArt name={doc} size="100%" />
        </button>
      )}
    </div>
  )
}

export function Conversation({ actor, room, screen, profile }: ActorProps) {
  const [speaking, setSpeaking] = useState(false)
  const [choice, setChoice] = useState<2 | 4>(4)
  const boss = speaking && !room.quiet
  useEffect(() => {
    if (!speaking || screen.paused) {
      return
    }
    const timeout = window.setTimeout(() => setSpeaking(false), 780)
    return () => window.clearTimeout(timeout)
  }, [speaking, screen.paused])
  const person = actor.person
  if (!person) {
    return null
  }
  const story = voice(person)
  const line = aside(person)
  const options: (2 | 4)[] = line === story[1] ? [2, 4] : [4]
  return (
    <div
      className="yp-chat ga-bar"
      data-speaker={boss ? 'boss' : 'staff'}
      role="group"
      aria-label="办公室闲谈"
    >
      <Face actor={actor} mood={boss ? 'listen' : screen.reply ? 'happy' : 'speak'} />
      <div>
        <div className="yp-who">
          <strong>{boss ? '老板' : person.name}</strong>
          {!boss && <span>{person.mood ?? story[0]}</span>}
        </div>
        <p aria-live="polite">{boss ? story[choice] : screen.reply ? story[choice + 1] : line}</p>
        <div className="yp-replies">
          {!screen.reply &&
            options.map((index, i) => (
              <Button
                key={index}
                size="xs"
                className={i === 0 ? 'ga-button' : undefined}
                variant="secondary"
                onClick={() => {
                  setChoice(index)
                  setSpeaking(!room.quiet)
                  room.respond()
                }}
              >
                {story[index]}
              </Button>
            ))}
          <Button size="xs" variant="outline" onClick={() => room.meet(person.id)}>
            <GameArt name="chat" size="1.12rem" />
            聊工作
          </Button>
          {profile && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                room.cancel()
                profile(person.id)
              }}
            >
              看工牌
            </Button>
          )}
          <Button variant="ghost" size="xs" onClick={() => room.cancel()}>
            走了
          </Button>
        </div>
      </div>
      <Face actor={screen.actors[0]} mood={boss ? 'speak' : 'listen'} />
    </div>
  )
}
