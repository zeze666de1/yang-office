import type { RoomPlan } from '../space'
import type { WorkTarget } from '../works'
import { sameTarget } from './targets'

export type Mark = { x: number; y: number; width: number; height: number }

export function markText(mark: Mark) {
  return `【原图圈选 左 ${mark.x}% · 上 ${mark.y}% · 宽 ${mark.width}% · 高 ${mark.height}%】`
}

export function readMark(description: string) {
  const [line] = description.split('\n', 1)
  const fields =
    /^【原图圈选 左 (\d{1,3})% · 上 (\d{1,3})% · 宽 (\d{1,3})% · 高 (\d{1,3})%】$/.exec(line)
  if (!fields) {
    return
  }
  const [, x, y, width, height] = fields.map(Number)
  const mark = { x, y, width, height }
  if (width && height && x + width <= 100 && y + height <= 100 && line === markText(mark)) {
    return mark
  }
  return undefined
}

// Rooms always used a 3:2 canvas. Older pictures and costumes have no reliable frame metadata.
export function sameRoomFrame(
  before: WorkTarget,
  target: WorkTarget,
  plan: RoomPlan | undefined,
  revision: number
) {
  if (
    !plan ||
    !sameTarget(before, target) ||
    !before.version ||
    before.version !== target.version ||
    before.roomId !== plan.id ||
    before.roomKey !== plan.key
  ) {
    return false
  }
  if (before.kind === 'room') {
    return (
      (before.part === 'floor' && before.version === plan.floorStyleId) ||
      (before.part === 'wall' && before.version === plan.wallStyleId)
    )
  }
  const piece = plan.pieces.find((p) => p.instanceId === before.instanceId)
  return (
    !!piece &&
    (before.kind === 'seat' || before.kind === 'furniture') &&
    before.version === String(revision) &&
    before.kindId === piece.kindId &&
    before.x === piece.x &&
    before.y === piece.y
  )
}
