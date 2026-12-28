import { partFor, type LookSlot } from './catalogue'
import { sheets } from '../scene/art'
import { departmentLooks } from '../growth/wardrobe'
import {
  actionArt,
  expressionKey,
  portraitArt,
  type ExpressionArt,
  type PortraitMood
} from './index'
import { portraitSheet, type material } from './materials'
import type { Figure, Pose } from './rig'
import { featureChange } from './cast-features'
import { castLayers } from './cast-layers'
import { smilingStance, speakingHands, teamCuts } from './team-cuts'
import { audit } from './service-cuts'

type Override = (slot: LookSlot) => ReturnType<typeof material> | undefined
type Surface = CanvasRenderingContext2D

// Collar and mouth anchors, in the 142-unit coordinate system of the dialogue sheets.
// The mouth is sampled separately so props held near a face never move with its head.
const anchors = [
  [74, 87, 74, 77],
  [73, 80, 73, 71],
  [74, 85, 74, 76],
  [73, 82, 73, 73],
  [74, 78, 74, 69],
  [72, 86, 75, 77],
  [79, 87, 81, 78],
  [80, 84, 82, 76],
  [74, 80, 77, 73],
  [74, 87, 74, 77],
  [72, 85, 74, 76],
  [74, 90, 76, 81],
  [73, 82, 74, 73],
  [74, 90, 74, 81]
] as const

// These four cuts follow the long hair or the backpack edge on the original art.
// A single horizontal crop cuts off the ponytails and picks up the rolled drawings.
const readerChin = 'M0 0H142V85H92L84 89H75L66 84L56 90'
const outlines: Partial<Record<number, string>> = {
  5: 'M0 0H142V84H90L78 88H66L59 85L43 90L37 99L33 111L29 120H0Z',
  6: `${readerChin}L49 99L46 116L49 127L39 141H0Z`,
  7: 'M0 0H142V80H93L85 86H78L68 81L59 74L50 70L44 57L39 39H0Z',
  11: 'M0 0H142V87H88L81 92H71L63 88L58 93L46 97L40 104L40 114L35 121H0Z'
}

const clothing = ['coat', 'fabric', 'prop'] as const
function chosen(figure: Figure, slots: readonly LookSlot[]) {
  return slots.some((slot) => {
    const value = figure.parts?.[slot]
    return value && value !== 'original'
  })
}

function frame(figure: Figure, mood: PortraitMood) {
  const role = figure.maintenance ? 'maintenance' : figure.avatar === 13 ? 'boss' : undefined
  const art = portraitArt(expressionKey(figure.avatar, role), mood)
  const image = portraitSheet(art)
  return image && { image, rect: art.rect }
}

function originalLook(figure: Figure, custom: Override) {
  return (
    !featureChange(figure.maintenance ? 12 : figure.avatar, figure.parts) &&
    !custom('hair') &&
    !custom('glasses')
  )
}

function stockClothes(figure: Figure, custom: Override) {
  return !chosen(figure, clothing) && !custom('coat') && !custom('prop')
}

// The nine founding roles share the same grid across cast, step and stride.
// Keep the original composition and use the live rig whenever hands, seats or clothing change.
function originalCell(figure: Figure, index: number) {
  const id = figure.avatar
  if (figure.maintenance || !departmentLooks[id]) {
    return
  }
  const size = 418
  const art: ExpressionArt = {
    url: sheets[index],
    width: size * 3,
    height: size * 3,
    rect: [(id % 3) * size, Math.floor(id / 3) * size, size, size]
  }
  const image = portraitSheet(art)
  return image && { image, rect: art.rect }
}

// Only borrow cloth from the wearer's own first-edition art. Choosing a
// garment or tint takes precedence even if it has the same uniform number.
export function uniformDetail(figure: Figure) {
  if (figure.maintenance || chosen(figure, ['coat', 'fabric'])) {
    return
  }
  if (figure.avatar === 4 && figure.parts?.prop === 'design') {
    return originalCell(figure, 0)?.image
  }
  if (figure.avatar === 2) {
    return frame(figure, 'listen')?.image
  }
  return undefined
}

export function drawOriginalStance(ctx: Surface, figure: Figure, pose: Pose, custom: Override) {
  const job =
    pose.motion === 'work' &&
    !figure.maintenance &&
    !!departmentLooks[figure.avatar] &&
    (figure.role === undefined || figure.role === figure.avatar)
  if (
    (!job && pose.motion !== 'idle' && pose.motion !== 'walk') ||
    pose.seated ||
    pose.visit ||
    pose.carrying ||
    pose.exchange ||
    (pose.mood &&
      pose.mood !== 'listen' &&
      pose.mood !== 'happy' &&
      !(job && pose.mood === 'work')) ||
    !stockClothes(figure, custom) ||
    custom('pin') ||
    (figure.pin && figure.pin !== 'none') ||
    (figure.parts?.pin && figure.parts.pin !== 'none' && figure.parts.pin !== 'original')
  ) {
    return false
  }
  const edited = !originalLook(figure, custom)
  const id = figure.avatar
  const team = teamCuts(id)
  const ink =
    edited && (id === 2 || team) && !figure.maintenance ? frame(figure, 'listen') : undefined
  if (edited && !ink) {
    return false
  }
  const step = pose.motion === 'walk' ? 1 + (Math.floor(((pose.step || 1) - 1) / 2) % 2) : 0
  // Reading and using the tool are the first two cells. The last is a
  // celebration, not a work loop. Edited clothes and props use the rig.
  const inspecting = pose.beat === 1
  const action = job ? actionArt(departmentLooks[figure.avatar], inspecting ? 1 : 0) : undefined
  const sheet = action && portraitSheet(action)
  const cell = action ? sheet && { image: sheet, rect: action.rect } : originalCell(figure, step)
  if (!cell) {
    return false
  }
  const side = ctx.canvas.width
  ctx.save()
  if ((pose.direction === -1) !== (figure.avatar === 4 && !step && !job)) {
    ctx.translate(side, 0)
    ctx.scale(-1, 1)
  }
  if (ink) {
    const walk = [undefined, 'step', 'stride'] as const
    const move = job ? (inspecting ? 'inspect' : 'read') : walk[step]
    ctx.scale(side / 142, side / 142)
    castLayers(
      ctx,
      figure,
      pose,
      id,
      cell,
      headOutline(id),
      custom('hair'),
      custom('glasses'),
      undefined,
      anchors[id].slice(2),
      { standing: true, ink, move: team ? team[move ?? 'stance'] : move }
    )
  } else {
    ctx.drawImage(cell.image, ...cell.rect, 0, 0, side, side)
  }
  ctx.restore()
  return true
}

export function drawOriginalPortrait(
  ctx: Surface,
  figure: Figure,
  mood: PortraitMood,
  custom: Override,
  pose: Pose
) {
  if (!stockClothes(figure, custom)) {
    return false
  }
  if (!originalLook(figure, custom)) {
    const id = figure.maintenance ? 12 : figure.avatar
    const anchor = anchors[id]
    const team = teamCuts(id)
    const portraits = id === 2 ? audit.portraits : team?.portraits
    const hair = custom('hair')
    const glasses = custom('glasses')
    const fitted = id === 2 || !!team
    const hairOnly =
      !glasses &&
      !chosen(figure, ['skin', 'visage', 'glasses']) &&
      (!!hair || partFor('hair', figure.parts?.hair)?.index !== undefined)
    // Keep the speaking pose during pauses. The two existing speakers
    // already support gesture changes independently of a hairstyle.
    const gesture = mood === 'speak' && (id === 7 || id === 8 || (fitted && hairOnly))
    const smile = mood === 'happy' && hairOnly && fitted
    const action = gesture ? speakingHands[id] : smile ? smilingStance[id] : undefined
    const portrait = mood === 'puzzled' || mood === 'work' ? portraits?.[mood] : action
    if (mood !== 'listen' && mood !== 'speak' && !smile && !(portrait && hairOnly)) {
      return false
    }
    const cell = smile
      ? originalCell(figure, 0)
      : frame(figure, portrait || gesture ? mood : 'listen')
    if (!anchor || !cell || (!fitted && (hair || chosen(figure, ['hair'])))) {
      return false
    }
    ctx.save()
    if (smile) {
      // The default happy crop is offset inside the 418px standing cell.
      ctx.translate((-62 * ctx.canvas.width) / 294, 0)
      ctx.scale(418 / 294, 418 / 294)
    }
    ctx.scale(ctx.canvas.width / 142, ctx.canvas.height / 142)
    castLayers(
      ctx,
      figure,
      { ...pose, mood },
      id,
      cell,
      headOutline(id),
      hair,
      glasses,
      gesture && pose.speak === false
        ? frame(figure, 'listen')
        : !gesture && mood === 'speak' && (pose.speak ?? true)
          ? frame(figure, 'speak')
          : undefined,
      anchor.slice(2),
      fitted
        ? {
            standing: smile,
            ink: cell,
            portrait,
            move: smile && !portrait ? team?.stance : undefined
          }
        : undefined
    )
    ctx.restore()
    return true
  }
  const smiling = mood === 'happy' && originalCell(figure, 0)
  if (smiling) {
    const [x, y] = smiling.rect
    ctx.drawImage(smiling.image, x + 62, y, 294, 294, 0, 0, ctx.canvas.width, ctx.canvas.height)
    return true
  }
  const cell = frame(figure, mood)
  if (!cell) {
    return false
  }
  ctx.drawImage(cell.image, ...cell.rect, 0, 0, ctx.canvas.width, ctx.canvas.height)
  return true
}

function headOutline(id: number) {
  const [x, y] = anchors[id]
  return new Path2D(
    outlines[id] ?? `M0 0H142V${y - 3}H${x + 14}Q${x} ${y + 8} ${x - 14} ${y - 3}H0Z`
  )
}

// Use the same actor and expression in a room as on the badge. Arms, clothing,
// held objects and seated/standing positions still come from the live pose.
export function drawOriginalHead(
  ctx: Surface,
  figure: Figure,
  pose: Pose,
  custom: Override,
  overlap: number
) {
  const id = figure.maintenance ? 12 : figure.avatar
  const cell = frame(figure, 'listen')
  const anchor = anchors[id]
  if (!cell || !anchor) {
    return false
  }
  const [x, y, mouthX, mouthY] = anchor
  ctx.save()
  const scale = (91 + overlap) / y
  ctx.translate(0, overlap)
  ctx.scale(scale, scale)
  ctx.translate(-x, -y)
  const hair = custom('hair')
  const style = partFor('hair', figure.parts?.hair)?.index
  const braidFit = id === 0 || id === 1 || id === 3 || id === 4 || id === 6 || id === 7 || id === 8
  const fittedBraid = braidFit && pose.close && !hair && style === 6 && chosen(figure, clothing)
  // The new braid is already behind the face. Extending the clip down the
  // original braid would bring a sliver of the old green sleeve with it.
  let outline = id === 6 && fittedBraid ? new Path2D(`${readerChin}H0Z`) : headOutline(id)
  if (id === 7 && fittedBraid) {
    outline = new Path2D('M55 0H142V80H93L85 86H78L68 81L59 74L55 71Z')
  }
  if (!hair && style === undefined) {
    ctx.clip(outline)
  }
  castLayers(
    ctx,
    figure,
    pose,
    id,
    cell,
    outline,
    hair,
    custom('glasses'),
    pose.mood === 'speak' && (pose.speak ?? true) ? frame(figure, 'speak') : undefined,
    [mouthX, mouthY],
    fittedBraid ? { standing: false, ink: cell, headOnly: outline } : undefined
  )
  ctx.restore()
  return true
}
