import { front, spot, type RoomLayout } from './layouts'

// The atlas has the same doors and camera in each room. The chair is behind the desk,
// deliberately outside the visitor's walkable area. The foreground crop hides the legs.
function office(
  chairX: number,
  edge: number,
  bottom: number,
  boardX: number,
  cabinetX: number,
  aisle = cabinetX - 3
): RoomLayout {
  const approach = bottom + 9
  return {
    spawn: [50, 91],
    chair: [chairX, edge + 4],
    walkable: [
      [17, 51],
      [32, 51],
      [33, bottom + 1],
      [69, bottom + 1],
      [70, 42],
      [88, 42],
      [88, 54],
      [aisle, 56],
      [aisle, 87],
      [77, 90],
      [77, 94],
      [21, 94],
      [21, 70],
      [17, 64]
    ],
    interactions: [
      // Keep the crest below the host's name, including the compact room at 125% zoom.
      spot('desk', '翻工牌', [36, approach], [36, bottom - 8, 28, 8]),
      spot('board', '项目板', [25, 55], [boardX, 12, 21, 31]),
      spot('frame', '作品墙', [79, 47], [73, 10, 22, 28]),
      spot('files', '文件架', [aisle - 3, 72], [cabinetX, 60, 97 - cabinetX, 23])
    ],
    foreground: [
      front(bottom, [
        [35, edge],
        [66, edge],
        [66, bottom],
        [35, bottom]
      ])
    ]
  }
}

export const directorRooms = {
  'director-design': office(50, 26, 47, 6, 78),
  'director-service': office(50, 27, 49, 5, 84, 69),
  'director-discovery': office(50, 29, 47, 5, 78),
  'director-manager': office(50, 29, 49, 5, 78),
  'director-production': office(50, 29, 52, 13, 79),
  'director-hr': office(50, 30, 53, 10, 80),
  'director-quality': office(50, 29, 49, 11, 81),
  'director-finance': office(51, 28, 52, 13, 81),
  'director-knowledge': office(50, 28, 49, 8, 80),
  'director-external': office(50, 28, 50, 8, 81),
  'director-maintenance': office(51, 32, 52, 8, 80),
  'director-common': office(51, 30, 53, 8, 80)
}
