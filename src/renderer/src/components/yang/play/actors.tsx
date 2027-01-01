import { useEffect, useState, type PointerEvent } from 'react'
import { useOfficeAssets } from '../assets'
import { beginLine, setActorLibrary } from './figure'
import { GameArt } from '../illustration'
import { Face } from './Encounter'
import { Button } from '@/components/ui/button'
import { accessories, growthPortraitArt } from '../growth/Portrait'
import { voice } from '../life/stories'
import { staffCaption } from './staff-caption'
import { pawnLabel } from './labels'
import { stateOf } from '../scene/layout'
import { aside, type Actor } from './cast'
import type { Room } from './room'
import type { RoomScreen } from './screen'
import type { PlayPerson } from './types'

type ActorProps = {
  actor: Actor
  room: Room
  screen: RoomScreen
  profile?: (id: string) => void
}

const OwnerCrown = accessories.find(([id]) => id === 'crown')?.[2]

export function Pawn({ actor, room, screen, profile }: ActorProps) {
  const assets = useOfficeAssets()
  const revision = assets?.revision
  // The UI receives snapshots. The actor renderer keys its cache by the live instance.
  const live = actor.person ? room.people.get(actor.person.id) : room.boss
  useEffect(() => {
    if (live) {
      setActorLibrary(live, assets)
    }
  }, [live, assets, revision])
  const person = actor.person
  if (!person) {
    return (
      <div className="yp-pawn yp-player" data-play-pawn="player" aria-label="老板">
        {OwnerCrown && <OwnerCrown className="yp-crown" />}
      </div>
    )
  }
  if (actor.visitor === 'leave') {
    return <div className="yp-pawn" data-play-pawn="leaving" aria-hidden />
  }
  const { text, detail: activity, request, delivery } = staffCaption(person)
  const label = pawnLabel(person, screen.actors)
  const { decoration } = growthPortraitArt({ person })
  const work = person.bubble?.trim()
  const smallTalk = screen.speech === person.id && !screen.target ? aside(person) : undefined
  const Decoration = accessories.find(([id]) => id === person.accessory)?.[2]
  const meet = () => room.meet(person.id)
  // Crossing the parked lift cursor also fires pointerenter. Only pause for an active pointer.
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') {
      room.hover(person.id)
    }
  }
  const isVisitor = !!actor.visitor
  const knock = actor.visitor === 'knock'
  const doc = person.handoff?.kind === 'delivery' ? 'file' : 'mail'
  const detail = stateOf(person.status)

  return (
    <div
      className="yp-pawn"
      data-play-pawn="staff"
      data-play-person={person.id}
      data-kind={person.fairy ? 'fairy' : 'staff'}
      data-state={detail}
      data-guest={actor.visitor}
      data-document={person.handoff?.kind}
      data-aimed={screen.target === person.id}
      onPointerMove={hold}
      onPointerDown={hold}
      onPointerLeave={() => {
        room.hover()
      }}
    >
      {person.fairy && Decoration && <Decoration className="yp-hat" aria-hidden />}
      {person.fairy && <GameArt name="spark" className="yp-dust" />}
      <button
        type="button"
        className="yp-hit"
        aria-label={`走近${label.full}说话 · ${activity}`}
        onClick={meet}
      >
        {(request || delivery) && (
          <span className="yp-state">
            <GameArt name={decoration} />
          </span>
        )}
      </button>
      <button
        type="button"
        className="yp-name"
        aria-label={profile ? `查看${label.full}的工牌 · ${activity}` : `找${label.full}说话`}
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
        <span className="yp-person-name">{label.short}</span>
        <span
          className="yp-brief"
          data-request={request || undefined}
          data-file={!!delivery || undefined}
        >
          {delivery && <GameArt name="file" />}
          <span>{text}</span>
        </span>
      </button>
      <span className="yp-caption">
        {label.full === person.name ? activity : `${label.full} · ${activity}`}
      </span>
      {work || knock ? (
        <button
          type="button"
          className="yp-speech ga-scroll yp-letter"
          data-knock={knock}
          aria-label={work ? `${label.short} · ${work}` : `接待${label.short}`}
          onClick={() => (work ? room.handleBubble(person.id) : meet())}
        >
          <GameArt name={knock ? 'bell' : doc} />
          <span>{knock ? '笃、笃' : work}</span>
        </button>
      ) : smallTalk ? (
        <button
          type="button"
          className="yp-speech ga-scroll yp-banter"
          aria-label={`听${label.short}说说 · ${smallTalk}`}
          onClick={() => room.meet(person.id, true)}
        >
          <span>{smallTalk}</span>
        </button>
      ) : null}
      {delivery && !isVisitor && room.key === 'project' && screen.actors.length > 4 && (
        <span className="yp-caption yp-file-tip" aria-hidden="true">
          {work}
        </span>
      )}
      {isVisitor && work && !knock && (
        <button
          type="button"
          className="yp-envelope"
          aria-label={`接过${label.short}的${person.handoff?.kind === 'delivery' ? '交件' : '信'}`}
          onClick={() => room.handleBubble(person.id)}
        >
          <GameArt name={doc} size="100%" />
        </button>
      )}
    </div>
  )
}

// A personal aside can replace the department's opening line. Keep its
// follow-up conversational, without treating a reply as a work request.
function personalReply(person: PlayPerson): readonly [string, string] | undefined {
  const { trait, mood, position } = person
  if (trait === undefined) {
    return undefined
  }
  switch (trait) {
    case '爱钻研':
      return mood === '比色卡'
        ? ['两张白，差在哪儿？', '来窗边看。刚才还像牛奶的这张，见了天光有点蓝。']
        : ['又发现什么了？', '还差一点儿。最有意思的地方，第一眼总看漏。']
    case '喜欢结伴':
      return mood === '比色卡'
        ? ['算我一个？', '好呀！先别说喜欢哪张，数到三，咱们一起指。']
        : ['我也能来吗？', '来呀，我往旁边挪挪。你坐这儿，正好。']
    case '爱张罗':
      return ['要我帮忙吗？', '帮我占个靠窗的位置，我去搬两把椅子。']
    case '爱跨界':
      return ['还想试点别的？', '嗯，隔壁桌的点子，跟我的放一块儿说不定正合适。']
    case '念旧搭子':
      if (position === 'director' && mood === '碰见搭档') {
        return ['还坐老地方？', '嗯，窗边那桌。我去占座，这回换我带茶。']
      }
      return ['还惦记老搭档呢？', '当然。对个眼神就知道，今天又是谁忘带杯子了。']
    default:
      return undefined
  }
}

export function Conversation({ actor, room, screen, profile }: ActorProps) {
  const [speaking, setSpeaking] = useState(false)
  const [choice, setChoice] = useState<readonly [string, string]>()
  const boss = speaking && !room.quiet
  const speakerId = boss ? undefined : actor.person?.id
  useEffect(() => beginLine(room, speakerId), [room, speakerId, screen.paused])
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
  const options: (readonly [string, string])[] =
    line === story[1]
      ? [
          [story[2], story[3]],
          [story[4], story[5]]
        ]
      : [personalReply(person) ?? [story[4], story[5]]]
  const [question, answer] = choice ?? options[0]
  return (
    <div
      className="yp-chat ga-bar"
      data-speaker={boss ? 'boss' : 'staff'}
      role="group"
      aria-label="办公室闲谈"
    >
      <Face actor={actor} room={room} mood={boss ? 'listen' : 'speak'} />
      <div>
        <div className="yp-who">
          <strong>{boss ? '老板' : pawnLabel(person, screen.actors).short}</strong>
          {!boss && <span>{person.mood ?? story[0]}</span>}
        </div>
        <p aria-live="polite">{boss ? question : screen.reply ? answer : line}</p>
        <div className="yp-replies">
          {!screen.reply &&
            options.map((pair, i) => (
              <Button
                key={pair[0]}
                size="xs"
                surface={i === 0 ? 'office' : undefined}
                variant="secondary"
                onClick={() => {
                  setChoice(pair)
                  setSpeaking(!room.quiet)
                  room.respond()
                }}
              >
                {pair[0]}
              </Button>
            ))}
          <Button size="xs" variant="outline" onClick={() => room.meet(person.id)}>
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
      <Face actor={screen.actors[0]} room={room} mood={boss ? 'speak' : 'listen'} />
    </div>
  )
}
