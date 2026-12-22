import crew from '../../../../../../resources/yang/rooms/crew.png'

export type CrewKind = 'boss' | 'fairy' | 'maintenance'
export type CrewRect = [x: number, y: number, width: number, height: number]

// Match each pose to the same foot anchor even when the source cells have uneven padding.
const cuts: Record<CrewKind, { row: number; frames: [CrewRect, CrewRect, CrewRect] }> = {
  boss: {
    row: 0,
    frames: [
      [89, 51, 342, 342],
      [461, 48, 342, 342],
      [841, 50, 342, 342]
    ]
  },
  fairy: {
    row: 1,
    frames: [
      [122, 440, 286, 286],
      [484, 435, 286, 286],
      [845, 441, 286, 286]
    ]
  },
  maintenance: {
    row: 2,
    frames: [
      [84, 845, 350, 350],
      [453, 843, 350, 350],
      [834, 843, 350, 350]
    ]
  }
}

export function crewArt(kind: CrewKind, frame = 0) {
  const { row, frames } = cuts[kind]
  const col = frame === 1 || frame === 2 ? frame : 0
  return { url: crew, columns: 3, rows: 3, col, row, rect: frames[col] }
}
