import type { Art } from './hair-art'
import { uniforms } from './materials'
import { uniformDetail } from './original-cast'
import type { Figure } from './rig'

// Original sheet coordinates, before the figure is turned or cropped. Only
// the torso is changed. The walking compositor still supplies the near arm.
type Point = [number, number]
const knots: Partial<Record<number, Point>> = {
  0: [236, 68],
  1: [679, 68],
  8: [231, 67],
  9: [611, 102],
  10: [1122, 67],
  11: [1556, 67]
}
// Clasp, exposed hem centre and usable radius below the cuff or knee.
type Cape = [number, number, number, number, number]
const capes: Partial<Record<number, Cape>> = {
  6: [1096, 569, 1006, 716, 12],
  12: [238, 513, 141, 712, 17],
  13: [628, 561, 538, 718, 10]
}
const trimmed = new WeakMap<Art, Art>()
type Surface = CanvasRenderingContext2D

function lapel(ctx: Surface, sheet: HTMLImageElement, [x, y]: Point) {
  // The manager faces left in cast.png. Follow the edge above the book
  // and below the chin, leaving the original shirt, tie and star together.
  ctx.translate(x, y)
  ctx.scale(-1.25, 1.25)
  ctx.translate(-608, -591)
  ctx.clip(new Path2D('M570 596L590 582H610L629 577L647 587L650 606L622 616L615 638H585L569 627Z'))
  ctx.drawImage(sheet, 569, 576, 82, 63, 569, 576, 82, 63)
}

function cape(ctx: Surface, sheet: HTMLImageElement, [x, y, hx, hy, radius]: Cape) {
  // The left shoulder of the original listen pose is clear of both pages.
  // Follow its gold piping and keep the cloth above the white sleeve.
  ctx.save()
  ctx.transform(0.94, -0.22, 0, 1, x, y)
  ctx.translate(-194, -994)
  ctx.clip(new Path2D('M94 981Q119 965 151 966L177 989L187 1005Q145 1038 82 1046Z'))
  ctx.drawImage(sheet, 82, 965, 106, 82, 82, 965, 106, 82)
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, 18, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(sheet, 178, 978, 32, 32, x - 18, y - 18, 36, 36)
  ctx.restore()
  ctx.beginPath()
  ctx.arc(hx, hy, radius, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(sheet, 92, 985, 32, 32, hx - radius, hy - radius, radius * 2, radius * 2)
}

export function trimUniform(figure: Figure, index: number, body: Art): Art {
  const knot = figure.avatar === 4 ? knots[index] : undefined
  const panel = figure.avatar === 2 ? capes[index] : undefined
  if (!knot && !panel) {
    return body
  }
  const sheet = uniformDetail(figure)
  if (!sheet) {
    return body
  }
  // The source object already identifies the cell and skin palette. Never
  // write into it: other employees and undo can reuse exactly that material.
  const cached = trimmed.get(body)
  if (cached) {
    return cached
  }
  const [sx, sy, width, height] = uniforms[index].rect
  const canvas = document.createElement('canvas')
  canvas.width = body.rect[2]
  canvas.height = body.rect[3]
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return body
  }
  ctx.drawImage(body.image, ...body.rect, 0, 0, canvas.width, canvas.height)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.scale(canvas.width / width, canvas.height / height)
  ctx.translate(-sx, -sy)
  if (knot) {
    lapel(ctx, sheet, knot)
  } else if (panel) {
    cape(ctx, sheet, panel)
  }
  const result: Art = { image: canvas, rect: [0, 0, canvas.width, canvas.height] }
  trimmed.set(body, result)
  return result
}
