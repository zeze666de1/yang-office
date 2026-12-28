import { partFor } from './catalogue'
import { motionMask, moves, type CastMove } from './audit-motion'
import { features } from './cast-features'
import { fitHair, headFor } from './face-geometry'
import type { Art } from './hair-art'
import { miniHair } from './mini-hair'
import type { Figure } from './rig'
import { teamCuts, type PortraitCut } from './team-cuts'

type Surface = CanvasRenderingContext2D
export type CastCut = {
  standing: boolean
  ink: Art
  move?: CastMove
  headOnly?: Path2D
  portrait?: PortraitCut
}

// Native sheet coordinates. Follow the parting, the outer ears and hoops,
// then the shoulders and BOTH sheets of paper. Only the old hair is outside.
const badge =
  'M0 221H118L125 209Q119 201 128 193Q114 185 118 164L123 159L133 159L133 144' +
  'Q177 137 190 95Q232 87 244 133L250 154Q275 164 252 186L259 198Q257 216 234 211' +
  'L228 203L211 215L224 224H368V368H0Z'
const stance =
  'M0 149L78 151L142 161L157 164L156 148Q143 143 144 127L150 123L165 111' +
  'Q200 95 204 62Q238 58 248 88L262 102L254 125Q256 145 229 154L250 171L269 139H418V418H0Z'

// Project the listen-cell lens centres onto the more oblique standing face.
// Both inputs and outputs use castLayers' 142-unit drawing space.
export function stanceEyes(ctx: Surface) {
  ctx.scale(142 / 418, 142 / 418)
  ctx.transform(2.02, -0.18, 0.18, 2.12, 54.3, -5.2)
}

export function stanceMask(ctx: Surface, mark: (path: Path2D, colour: string) => void) {
  ctx.save()
  ctx.scale(142 / 418, 142 / 418)
  mark(new Path2D('M0 0H418V138H269L252 158H144L78 149H0Z'), '#f00')
  ctx.save()
  ctx.beginPath()
  ctx.rect(140, 55, 125, 113)
  ctx.clip()
  mark(new Path2D(stance), '#0f0')
  ctx.restore()
  mark(
    new Path2D(
      'M89 208L97 203H102L111 214L114 227L104 236L98 235L88 221Z' +
        'M295 220L304 207H316L321 213L310 231L302 235L294 229Z' +
        'M140 365L163 371L158 382H137ZM214 372H239L247 384H214Z'
    ),
    '#00f'
  )
  ctx.restore()
}

function fillRegion(ctx: Surface, region: Path2D, colour: string) {
  ctx.fillStyle = colour
  ctx.fill(region)
}

export function portraitMask(
  ctx: Surface,
  id: number,
  outline: Path2D,
  hands: string,
  move?: CastMove
) {
  const [, , , , path] = features[id]
  const w = ctx.canvas.width
  ctx.clearRect(0, 0, 142, 142)
  // Keep the three masks on one canvas so a colour shared by a prop and
  // skin can only be recoloured inside the corresponding area.
  const mark = (region: Path2D, colour: string) => fillRegion(ctx, region, colour)
  if (move) {
    motionMask(ctx, move, mark)
    return ctx.getImageData(0, 0, w, w).data
  }
  if (id === 2 && w === 418) {
    stanceMask(ctx, mark)
    return ctx.getImageData(0, 0, w, w).data
  }
  mark(outline, '#f00')
  const exposed = new Path2D(path)
  mark(exposed, '#0f0')
  ctx.strokeStyle = '#0f0'
  ctx.lineWidth = 3
  ctx.stroke(exposed)
  mark(new Path2D(hands), '#00f')
  return ctx.getImageData(0, 0, w, w).data
}

// Fit the replacement behind the original eyes and costume, in the native
// framing rather than the zoom used for a head attached to an animated body.
export function nativeHair(
  ctx: Surface,
  figure: Figure,
  cell: Art,
  wig: Art,
  index: number,
  cut: CastCut
) {
  const { standing, move } = cut
  const plan = headFor(figure, figure.fitManner)
  const rect = fitHair(plan, index)
  const size = cell.rect[2]
  const team = typeof move === 'object' ? move : undefined
  const frame = typeof move === 'string' ? moves[move] : team
  const { cx, cy, unit, keep } =
    frame ??
    cut.portrait ??
    teamCuts(figure.avatar)?.badge ??
    (standing
      ? { cx: 215, cy: 115, unit: 1.87, keep: stance }
      : { cx: 190, cy: 163, unit: 2.48, keep: badge })
  const width = rect.w * unit
  const offset = rect.x - plan.center + (index === 11 ? 13 : 0)
  const left = Math.max(5, Math.min(size - width - 5, cx + offset * unit))
  // In the 1.61x uniform close-up the viewport starts at x=34 in the
  // 368px manager portrait. Fit the braid inside it, fixing the far temple.
  const x = cut.headOnly ? Math.max(45, left) : left
  const y = Math.max(5, cy + (rect.y - plan.eyeY - 2) * unit)
  ctx.save()
  ctx.scale(142 / size, 142 / size)
  if (cut.portrait) {
    // Exclude the opaque foreground before drawing hair. The original ink
    // contains translucent pixels even inside the lenses and sleeves.
    const mask = new Path2D(cut.portrait.foreground)
    mask.rect(0, 0, size, size)
    ctx.clip(mask, 'evenodd')
  }
  const temple = cut.portrait?.temple
  if (temple) {
    // The swept fringe of the original extends into the space above the ear.
    const shade = index === 10 ? '#31354e' : '#563944'
    fillRegion(ctx, new Path2D(temple), partFor('dye', figure.parts?.dye)?.swatch ?? shade)
  }
  if (team?.flipped) {
    ctx.translate(size, 0)
    ctx.scale(-1, 1)
  }
  const side =
    team?.profile ??
    (move === 'step' || move === 'stride' ? 'M0 0H267L287 78V102L241 142V210H0Z' : undefined)
  if (side) {
    ctx.clip(new Path2D(side))
  }
  ctx.beginPath()
  ctx.ellipse(cx, cy - 18 * unit, 22 * unit, 18 * unit, 0, 0, Math.PI * 2)
  if (side && (figure.avatar === 7 || figure.avatar === 8)) {
    // Fill the narrow opening behind the ear above the satchel strap.
    ctx.moveTo(cx + 6 * unit, cy)
    ctx.ellipse(cx - 11 * unit, cy, 17 * unit, 23 * unit, 0, 0, Math.PI * 2)
  }
  ctx.fillStyle = side
    ? (partFor('dye', figure.parts?.dye)?.swatch ?? '#563944')
    : (partFor('skin', figure.parts?.skin)?.swatch ?? '#ffcca4')
  ctx.fill()
  ctx.save()
  if (index === 10) {
    ctx.translate(x * 2 + width, 0)
    ctx.scale(-1, 1)
  }
  // The full braid projects to a 56px square on the 2x roster surface.
  const mini =
    !standing &&
    !cut.headOnly &&
    index === 6 &&
    ctx.canvas.width === 80 &&
    ctx.canvas.height === 80 &&
    Math.round((width * ctx.canvas.width) / size) === 56 &&
    Math.round((rect.h * unit * ctx.canvas.height) / size) === 56
  const source = mini ? miniHair(ctx.canvas, wig.image) : wig.image
  ctx.drawImage(source, ...wig.rect, x, y, width - (x - left), rect.h * unit)
  ctx.restore()
  ctx.restore()
  ctx.save()
  if (cut.headOnly) {
    ctx.clip(cut.headOnly)
  }
  ctx.scale(142 / size, 142 / size)
  const finger =
    !standing && figure.avatar === 8 && cut.ink.rect[0] === 368
      ? 'M74 225L92 168L109 149L137 144L148 174L121 224Z'
      : ''
  const brim = cut.portrait?.brim
  if (brim && (index === 3 || index === 12 || index === 13)) {
    // Work goggles and both hats overlap the forehead, but never the hands.
    const exposed = new Path2D(brim)
    exposed.rect(0, 0, size, size)
    ctx.clip(exposed, 'evenodd')
  }
  ctx.clip(new Path2D((team?.hairKeep ?? keep) + finger))
  ctx.drawImage(cell.image, ...cell.rect, 0, 0, size, size)
  ctx.restore()
}
