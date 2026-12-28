import type { Figure } from './rig'
import { partFor } from './catalogue'
import { defaultFaceLookFor, faceStyleFor } from './face-styles'
import { faceType, headPlan, type HeadPlan } from './head-plan'

// Measured extents of each hair sheet on the reference head, in collar
// space. They describe the artwork, not the geometry of the wearer's face.
const hairBounds = [
  [-53, -88, 102, 92],
  [-52, -87, 101, 93],
  [-55, -87, 104, 94],
  [-54, -87, 104, 93],
  [-53, -86, 101, 92],
  [-71, -88, 122, 112],
  [-58, -85, 106, 108],
  [-55, -88, 107, 93],
  [-53, -85, 104, 90],
  [-55, -85, 105, 94],
  [-48, -82, 99, 88],
  [-70, -91, 114, 104],
  [-53, -88, 104, 96],
  [-56, -87, 108, 97],
  [-55, -87, 106, 94],
  [-54, -86, 104, 94]
]

const offsets = [1, 2, 4, 2, 4, 1, 6, 3, 3, 9, 2, 5, 1, 1, 5, 1]

export function headFor(figure: Figure, manner = figure.manner) {
  const base = figure.maintenance ? 12 : figure.avatar
  const style = faceStyleFor(base, manner)
  return headPlan(faceType(style, figure.parts?.visage))
}

export function hairFor(figure: Figure) {
  const base = figure.maintenance ? 12 : figure.avatar
  const pick = partFor('hair', figure.parts?.hair)?.index
  return pick ?? (figure.maintenance ? 12 : defaultFaceLookFor(base, figure.manner).hair)
}

export function fitHair(head: HeadPlan, hair: number) {
  const [left, top, w, h] = hairBounds[hair]
  const sx = (head.rx + head.cheek) / 65
  const sy = (head.chin - head.crown) / 62.5
  const x = head.center + (left - 11.2) * sx
  const y = head.crown + (top + offsets[hair] + 57.6) * sy
  return { x, y, w: w * sx, h: h * sy }
}

export function faceSampleZoom(figure: Figure) {
  const plan = headFor(figure)
  const { x, y, w } = fitHair(plan, hairFor(figure))
  const reach = Math.max(-x, x + w) + Math.abs(Math.sin(plan.angle)) * (plan.eyeY - y)
  return Math.min(2.02, 111 / reach)
}
