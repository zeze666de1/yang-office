// Adapted from pixel-agents-hq/pixel-agents@746663c, core/src/layout/tileMap.ts. See NOTICE.txt.
// Use the room's binary floor mask and keep the four-connected walk and reachability identical.
export type TilePos = { col: number; row: number }

export function isWalkable(
  col: number,
  row: number,
  tileMap: boolean[][],
  blockedTiles: Set<string>
): boolean {
  const rows = tileMap.length
  const cols = rows > 0 ? tileMap[0].length : 0
  if (row < 0 || row >= rows || col < 0 || col >= cols) {
    return false
  }
  if (!tileMap[row][col]) {
    return false
  }
  if (blockedTiles.has(`${col},${row}`)) {
    return false
  }
  return true
}

export function getWalkableTiles(tileMap: boolean[][], blockedTiles: Set<string>): TilePos[] {
  const rows = tileMap.length
  const cols = rows > 0 ? tileMap[0].length : 0
  const tiles: TilePos[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isWalkable(c, r, tileMap, blockedTiles)) {
        tiles.push({ col: c, row: r })
      }
    }
  }
  return tiles
}

export function findPath(
  startCol: number,
  startRow: number,
  endCol: number,
  endRow: number,
  tileMap: boolean[][],
  blockedTiles: Set<string>
): TilePos[] {
  if (startCol === endCol && startRow === endRow) {
    return []
  }

  const key = (c: number, r: number) => `${c},${r}`
  const startKey = key(startCol, startRow)
  const endKey = key(endCol, endRow)

  const endWalkable = isWalkable(endCol, endRow, tileMap, blockedTiles)
  if (!endWalkable) {
    return []
  }

  const visited = new Set<string>()
  visited.add(startKey)

  const parent = new Map<string, string>()
  const queue: TilePos[] = [{ col: startCol, row: startRow }]

  const dirs = [
    { dc: 0, dr: -1 },
    { dc: 0, dr: 1 },
    { dc: -1, dr: 0 },
    { dc: 1, dr: 0 }
  ]

  for (let i = 0; i < queue.length; i++) {
    const curr = queue[i]
    const currKey = key(curr.col, curr.row)

    if (currKey === endKey) {
      const path: TilePos[] = []
      let k = endKey
      while (k !== startKey) {
        const [c, r] = k.split(',').map(Number)
        path.unshift({ col: c, row: r })
        k = parent.get(k)!
      }
      return path
    }

    for (const d of dirs) {
      const nc = curr.col + d.dc
      const nr = curr.row + d.dr
      const nk = key(nc, nr)

      if (visited.has(nk)) {
        continue
      }
      if (!isWalkable(nc, nr, tileMap, blockedTiles)) {
        continue
      }

      visited.add(nk)
      parent.set(nk, currKey)
      queue.push({ col: nc, row: nr })
    }
  }

  return []
}

export function walkDistances(
  from: TilePos,
  tileMap: boolean[][],
  blockedTiles: Set<string>
): Map<string, number> {
  const key = (tile: TilePos) => `${tile.col},${tile.row}`
  const distances = new Map<string, number>([[key(from), 0]])
  const queue: TilePos[] = [from]
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]
    const d = distances.get(key(at))!
    for (const [dc, dr] of STEPS) {
      const next = { col: at.col + dc, row: at.row + dr }
      const k = key(next)
      if (distances.has(k)) {
        continue
      }
      if (!isWalkable(next.col, next.row, tileMap, blockedTiles)) {
        continue
      }
      distances.set(k, d + 1)
      queue.push(next)
    }
  }
  return distances
}

const STEPS: readonly [number, number][] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
]
