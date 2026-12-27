import pins from '../../../../../../resources/yang/expressions/pins.png'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import type { OfficePerson } from '../company/roster'
import { actionArt, expressionKey, type PortraitMood, type ExpressionArt } from '../expressions'
import { GameArt, type GameArtName } from '../illustration'
import { actorFigure, makeActor, staffAppearance, type StaffAppearance } from '../play/cast'
import { identityFor, sheetStyle, wings } from '../play/performance'
import { stateOf } from '../scene/layout'
import type { Growth } from './profile'
import { fairyFilter } from './wardrobe'
import { FigureCanvas } from '../expressions/Figure'
import { portraitMood } from '../expressions/rig'
import '../expressions/portrait.css'

// Native image downsampling keeps eyes and thin outlines legible in small roster photos.
function Cutout({ art }: { art: ExpressionArt }) {
  const {
    url,
    width,
    height,
    rect: [x, y, w, h]
  } = art
  return (
    <img
      alt=""
      draggable={false}
      src={url}
      className="absolute max-w-none"
      style={{
        width: `${(width / w) * 100}%`,
        height: `${(height / h) * 100}%`,
        left: `${(-x / w) * 100}%`,
        top: `${(-y / h) * 100}%`
      }}
    />
  )
}

function brooch(rect: ExpressionArt['rect']) {
  const art = { url: pins, width: 1254, height: 1254, rect }
  return function Pin({ className }: { className?: string }) {
    return (
      <span
        aria-hidden
        className={cn('relative inline-block size-4 shrink-0 overflow-hidden', className)}
      >
        <Cutout art={art} />
      </span>
    )
  }
}

export const accessories = [
  ['none', '不戴', null],
  ['star', '黄铜星', brooch([61, 43, 534, 534])],
  ['leaf', '新芽', brooch([657, 58, 552, 552])],
  ['moon', '弯月', brooch([59, 684, 500, 500])],
  ['crown', '小王冠', brooch([657, 655, 540, 540])]
] as const

type Appearance = StaffAppearance & Partial<Pick<Growth, 'mood' | 'status' | 'bubble'>>

export type GrowthPortraitProps = {
  person: OfficePerson &
    Appearance & {
      nativeName?: string
      profile?: Pick<OfficePerson, 'employment' | 'departmentId' | 'position'>
      visitor?: boolean
      fairy?: boolean
      handoff?: { kind: 'request' | 'delivery' }
    }
  growth?: Appearance
  mood?: PortraitMood
  visitor?: boolean
  className?: string
  large?: boolean
  pin?: { label: string; open: () => void }
}

const ornaments: Record<PortraitMood, GameArtName> = {
  listen: 'spark',
  speak: 'chat',
  work: 'pen',
  happy: 'heart',
  puzzled: 'mail'
}

function expression({ person, growth, visitor }: GrowthPortraitProps): PortraitMood {
  const status = growth?.status ?? person.status
  const mood = growth?.mood ?? person.mood
  if (
    ['paused', 'unknown', 'offline', 'disabled', 'inactive'].includes(status ?? '') ||
    mood === '暂别工位'
  ) {
    return 'listen'
  }
  if (
    person.handoff?.kind === 'request' ||
    ((growth?.bubble || person.bubble) && !person.handoff) ||
    stateOf(status) === 'blocked' ||
    status === 'unverifiable' ||
    status === 'interrupted'
  ) {
    return 'puzzled'
  }
  if (visitor || person.visitor || person.handoff?.kind === 'delivery') {
    return 'speak'
  }
  if (stateOf(status) === 'busy' || status === 'monitoring' || (!status && mood === '正专心')) {
    return 'work'
  }
  if (mood && /喜上眉梢|碰见搭档|松了口气|开心|雀跃|兴奋/.test(mood)) {
    return 'happy'
  }
  return 'listen'
}

export function growthPortraitArt(props: GrowthPortraitProps) {
  const { person, growth, large } = props
  const appearance = staffAppearance(
    {
      ...person,
      departmentId: person.departmentId ?? person.profile?.departmentId,
      position: person.position ?? person.profile?.position,
      fairy:
        person.temporary ??
        person.fairy ??
        (person.employment ?? person.profile?.employment) === 'temporary'
    },
    growth
  )
  const actor = makeActor([0, 0], {
    ...appearance,
    id: person.id,
    name: person.nativeName ?? person.name
  })
  const { uniform } = appearance
  // The locker passes the actual card and a separate copy with the proposed outfit.
  const preview =
    large && person.avatar != null && growth && person !== growth && growth.temporary === false
  const key = preview ? expressionKey(actor.avatar) : identityFor(actor)
  const figure = actorFigure(actor)
  if (preview) {
    figure.maintenance = false
  }
  // A chosen face is not a message, a delivery or work in progress.
  const activity = preview ? 'listen' : expression(props)
  const mood = props.mood ?? portraitMood(uniform?.parts, activity)
  const art = key === 'fairy' ? wings[0] : actionArt(key, 0)
  const duty = !preview && activity === 'listen' ? uniform?.duty : undefined
  const showActivity = activity === 'puzzled' || activity === 'work' || activity === 'speak'
  const decoration =
    duty ??
    (person.handoff?.kind === 'delivery'
      ? 'file'
      : activity === 'puzzled' &&
          !growth?.bubble &&
          !person.bubble &&
          person.handoff?.kind !== 'request' &&
          !['waiting', 'permission', 'pending'].includes(growth?.status ?? person.status ?? '')
        ? 'search'
        : ornaments[activity])
  const filter = key === 'fairy' ? fairyFilter(uniform?.hue) : undefined
  return {
    key,
    figure,
    mood,
    art,
    decoration,
    duty,
    showActivity,
    style: { ...sheetStyle(art), filter }
  }
}

export function officeFaces(
  people: readonly GrowthPortraitProps['person'][],
  appearance: (id: string) => Appearance | undefined
) {
  return new Map(
    people.map((person) => [
      person.id,
      {
        name: person.name,
        portrait: (className?: string) => (
          <GrowthPortrait person={person} growth={appearance(person.id)} className={className} />
        )
      }
    ])
  )
}

// Only replace portraits already eligible for the local office treatment.
// Native pictures and remote colleagues are deliberately absent from the map.
export function withGrowthPortraits(
  eligible: ReturnType<typeof officeFaces>,
  growth: ReadonlyMap<string, Growth>
) {
  const cards = [...growth.values()].filter((card) => eligible.has(card.id))
  return new Map([...eligible, ...officeFaces(cards, (id) => growth.get(id))])
}

export default function GrowthPortrait(props: GrowthPortraitProps) {
  const { className, large, pin } = props
  const { key, figure, mood, decoration, art, showActivity, style } = growthPortraitArt(props)
  const accessory = figure.pin
  const Icon = accessories.find(([id]) => id === accessory)?.[2]
  return (
    <span
      aria-hidden={!pin}
      data-form={key === 'fairy' ? 'sprite' : 'colleague'}
      data-portrait={key}
      data-emotion={mood}
      className={cn('yang-portrait relative inline-block shrink-0', className ?? 'size-9')}
    >
      <span className="absolute inset-0 overflow-hidden">
        <span
          className="yang-portrait-art absolute inset-0 overflow-hidden"
          style={{ filter: style.filter }}
        >
          {key === 'fairy' ? (
            <Cutout art={art} />
          ) : (
            <FigureCanvas
              figure={figure}
              pose={{ motion: 'listen', mood, close: true }}
              play={large}
              fallback={<Cutout art={art} />}
            />
          )}
        </span>
      </span>
      {Icon &&
        (pin || key === 'fairy') &&
        (pin ? (
          <span
            className={cn(
              'yang-portrait-pin pointer-events-auto absolute',
              key === 'fairy' ? 'top-0 right-0' : 'yang-pin-hit'
            )}
          >
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={pin.label}
              title={pin.label}
              onClick={pin.open}
            >
              {key === 'fairy' && <Icon className="size-full" />}
            </Button>
          </span>
        ) : (
          <Icon className="yang-portrait-pin absolute top-0 right-0" />
        ))}
      {!large && showActivity && <GameArt name={decoration} className="yang-portrait-mark" />}
    </span>
  )
}
