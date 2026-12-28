import { useLayoutEffect } from 'react'
import { badgeName } from '../company/badges'
import { Button } from '@/components/ui/button'
import type { Growth } from '../growth/profile'
import { avatarFor } from '../growth/wardrobe'
import { accessories } from '../growth/Portrait'
import { ChangeMenu, openChange } from '../studio'
import { GameArt } from '../illustration'
import { scenes } from '../scene/art'
import { props } from '../rooms/parts'
import { FigureCanvas } from './Figure'
import { catalogue, lookSlots, partFor, slots, type LookSlot } from './catalogue'
import type { LookDraft } from './looks'
import type { Figure, Pose } from './rig'
import { faceMannerFor } from './face-styles'
import { useFitting } from './useFitting'
import { ImportedPieces } from './ImportedPieces'
import './atelier.css'

const poses = [
  ['idle', '站好'],
  ['walk', '走两步'],
  ['sit', '落座'],
  ['work', '开工'],
  ['give', '递件'],
  ['speak', '说话']
] as const

function Seat() {
  const {
    url,
    rect: [x, y, w, h],
    sheet: [width, height]
  } = props.chair
  return (
    <span
      className="yang-fitting-seat"
      aria-hidden
      style={{
        backgroundImage: `url("${url}")`,
        aspectRatio: `${w}/${h}`,
        backgroundSize: `${(width / w) * 100}% ${(height / h) * 100}%`,
        backgroundPosition: `${(x / (width - w)) * 100}% ${(y / (height - h)) * 100}%`
      }}
    />
  )
}

function PinSample({ id }: { id: string }) {
  const Pin = accessories.find(([name]) => name === id)?.[2]
  return Pin ? <Pin className="size-9" /> : null
}

export function lookFigure(card: Growth, draft: LookDraft): Figure {
  const { uniform } = card
  return {
    id: card.id,
    avatar: draft.avatar ?? uniform?.original ?? avatarFor(card),
    role: uniform?.role,
    manner: faceMannerFor(card.trait, card.department, card.position),
    fitManner: uniform?.fitManner,
    maintenance:
      draft.avatar == null &&
      (uniform?.maintenance || (card.departmentId === 'works' && card.position === 'director')),
    parts: draft.parts,
    pin: draft.parts.pin ?? (card.keepsake ? 'star' : undefined)
  }
}

const idle: Pose = { motion: 'idle' }

export function TryLook({
  card,
  draft,
  pose = idle
}: {
  card: Growth
  draft: LookDraft
  pose?: Pose
}) {
  return <FigureCanvas figure={lookFigure(card, draft)} pose={pose} />
}

export type FittingPreview = { personId: string; scope?: string; draft: LookDraft }

export function Atelier({
  card,
  onPreview
}: {
  card: Growth
  onPreview?: (preview?: FittingPreview) => void
}) {
  const fitting = useFitting(card)
  const {
    prefs,
    assets,
    saved,
    draft,
    slot,
    motion,
    setMotion,
    direction,
    setDirection,
    message,
    trial,
    pending,
    busy,
    changed,
    stale,
    active,
    adopted,
    canWear,
    trialStatus,
    changeTarget,
    selectSlot,
    cancelPart,
    reset,
    tryDraft,
    choose,
    commit,
    remember,
    recall,
    confirmParts,
    problem
  } = fitting
  useLayoutEffect(() => {
    if (!changed || !onPreview) {
      return undefined
    }
    onPreview({ personId: card.id, scope: prefs.scope, draft })
    return () => onPreview()
  }, [card.id, changed, draft, onPreview, prefs.scope])
  const selected = draft.parts[active] ?? 'original'
  const complexion = { skin: draft.parts.skin, visage: draft.parts.visage }
  const figure = lookFigure(card, draft)
  const pose: Pose = {
    motion,
    direction,
    mood:
      motion === 'speak'
        ? 'speak'
        : motion === 'work'
          ? 'work'
          : motion === 'give'
            ? 'listen'
            : undefined
  }
  const preview = (
    <span className="block size-32">
      <TryLook card={card} draft={draft} pose={pose} />
    </span>
  )
  const summary = lookSlots
    .map((key) => {
      const label = partFor(key, draft.parts[key])?.label
      return label && `${slots[key]} ${label}`
    })
    .filter(Boolean)
    .join('、')
  function options(key: LookSlot) {
    return {
      preview,
      scope: 'part' as const,
      onChoose: () => selectSlot(key),
      description: `保留${card.name}的其他穿搭，只改${slots[key]}。当前试穿第 ${figure.avatar + 1} 套${summary ? `，${summary}` : ''}。`
    }
  }
  return (
    <section data-look-person={card.id} className="yang-atelier space-y-2" aria-label="造型室">
      <div className="flex flex-wrap items-center gap-2">
        <GameArt name="design" size={26} />
        <h4 className="mr-auto text-sm font-semibold">造型室 · {badgeName(card)}</h4>
        <Button size="xs" variant="ghost" onClick={() => tryDraft({ parts: {} })}>
          原形象
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={!saved?.before || changed || !!pending || !!problem}
          onClick={() => commit(true)}
        >
          撤回换装
        </Button>
      </div>
      {card.temporary && <p className="text-xs">小精灵先戴挂饰，转正时穿上这里挑好的衣服。</p>}
      <div className="yang-fitting-room ga-panel">
        <div className="yang-mirror" data-motion={motion}>
          <span
            className="yang-fitting-scene"
            style={{ backgroundImage: `url("${scenes.studio}")` }}
          />
          <div className="yang-fitting-actor">
            {motion === 'sit' && <Seat />}
            <FigureCanvas figure={figure} pose={pose} play />
            {(['hair', 'coat'] as const).map((key) => (
              <ChangeMenu key={key} target={changeTarget(key)} {...options(key)}>
                <button
                  type="button"
                  className={`yang-fit-${key}`}
                  title={`改${slots[key]}`}
                  aria-label={`改当前${slots[key]}`}
                  onClick={() => openChange(changeTarget(key), options(key))}
                />
              </ChangeMenu>
            ))}
          </div>
          <span className="yang-fitting-close">
            <FigureCanvas
              figure={figure}
              pose={{ ...pose, motion: motion === 'speak' ? 'speak' : 'listen', close: true }}
            />
          </span>
          <Button
            size="xs"
            variant="outline"
            className="absolute bottom-1 left-1"
            onClick={() => setDirection(-direction)}
          >
            转身
          </Button>
        </div>
        <div className="yang-poses">
          {poses.map(([key, label]) => (
            <Button
              size="xs"
              variant={motion === key ? 'secondary' : 'ghost'}
              key={key}
              surface={motion === key ? 'office' : 'office-press'}
              aria-pressed={motion === key}
              onClick={() => setMotion(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="xs"
          variant={slot === 'set' ? 'secondary' : 'outline'}
          aria-pressed={slot === 'set'}
          disabled={busy}
          onClick={() => selectSlot('set')}
        >
          整套
        </Button>
        {lookSlots.map((key) => (
          <Button
            key={key}
            size="xs"
            variant={slot === key ? 'secondary' : 'outline'}
            aria-pressed={slot === key}
            disabled={busy}
            onClick={() => selectSlot(key)}
          >
            {slots[key]}
          </Button>
        ))}
      </div>
      <div className="yang-samples scrollbar-sleek" aria-label="试穿选项">
        {slot === 'set'
          ? Array.from({ length: 12 }, (_, avatar) => (
              <Button
                key={avatar}
                surface="office-press"
                variant="outline"
                aria-pressed={!figure.maintenance && figure.avatar === avatar}
                aria-label={`造型 ${avatar + 1}`}
                onClick={() =>
                  tryDraft({
                    avatar,
                    parts: { pin: draft.parts.pin, ...complexion }
                  })
                }
              >
                <TryLook
                  card={card}
                  draft={{ avatar, parts: complexion }}
                  pose={{ motion: 'idle', builtin: 'set' }}
                />
                <span>造型 {avatar + 1}</span>
              </Button>
            ))
          : catalogue
              .filter((part) => part.slot === slot)
              .map((part) => (
                <Button
                  key={part.id}
                  surface="office-press"
                  variant="outline"
                  aria-pressed={!adopted && selected === part.id}
                  onClick={() => choose(slot, part.id)}
                >
                  {part.swatch ? (
                    <span className="yang-dye" style={{ backgroundColor: part.swatch }} />
                  ) : slot === 'pin' && !['original', 'none'].includes(part.id) ? (
                    <PinSample id={part.id} />
                  ) : (
                    <TryLook
                      card={card}
                      draft={{
                        ...draft,
                        parts: {
                          ...draft.parts,
                          [slot]: part.id === 'original' ? undefined : part.id
                        }
                      }}
                      pose={{
                        motion: 'idle',
                        builtin: slot,
                        close: ['hair', 'glasses', 'visage', 'face', 'pin'].includes(slot)
                      }}
                    />
                  )}
                  <span>{part.label}</span>
                </Button>
              ))}
      </div>
      <ImportedPieces fitting={fitting} />
      {pending && assets && canWear && (
        <div className="flex gap-1">
          <Button
            size="xs"
            disabled={busy || !!problem || (changed && !trial?.before)}
            onClick={confirmParts}
          >
            {trial?.before ? '穿上常穿' : '穿上新件'}
          </Button>
          <Button size="xs" variant="ghost" disabled={busy} onClick={cancelPart}>
            取消试穿
          </Button>
        </div>
      )}
      <Button
        size="sm"
        variant="outline"
        onClick={() => openChange(changeTarget(active), options(active))}
      >
        <GameArt name="design" size={18} />
        都不对，我来说
      </Button>
      <div className="yang-fitting-actions flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          surface="office"
          disabled={!changed || busy || !!problem || !!trial?.before}
          onClick={() => commit(false)}
        >
          保存穿搭
        </Button>
        <Button size="sm" variant="ghost" onClick={() => reset()}>
          {stale ? '取回最新' : '取消'}
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={busy || !!problem || !!pending || !assets}
          onClick={remember}
        >
          记为常穿
        </Button>
        {saved?.favorite && (
          <Button
            size="xs"
            variant="outline"
            disabled={busy || !!problem || !!pending || (!!saved.favorite.bindings && !assets)}
            onClick={recall}
          >
            试穿常穿
          </Button>
        )}
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {problem ||
          (prefs.temporary
            ? '本机暂时存不下，换装仅在本次窗口有效。'
            : message ||
              trialStatus ||
              (changed ? '试穿中，保存后全楼换装。' : '点头发或上衣，直接说想改哪里。'))}
      </p>
    </section>
  )
}
