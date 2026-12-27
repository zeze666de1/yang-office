import { roomLayout, type RoomKey } from './catalog'
import type { RoomInteraction, RoomLayout } from './layouts'
import type { RoomPiece, RoomTemplate } from './module-types'
import { lookup, pieceSize, props, type facades, type surfaces, type Kind } from './parts'

type Position = [kind: Kind, x: number, y: number, flip?: boolean]
type Station = [x: number, y: number, left: Kind, right?: Kind]
type Theme = [
  floor: keyof typeof surfaces,
  wall: keyof typeof facades,
  carpet: Kind,
  stations: Station[],
  scenery: Position[],
  anchors: Kind[]
]

// Director rooms have a host desk, two framed wall panels and a visitor corner.
// The remaining floor is available for a second station or the department's equipment.
function study(
  floor: Theme[0],
  wall: Theme[1],
  carpet: Kind,
  x: number,
  specialty: Kind,
  cabinet: Kind,
  visitor: Kind,
  accessory: Kind,
  companion: Kind
): Theme {
  const opposite = x > 50
  const side = (a: number) => (opposite ? 100 - a : a)
  return [
    floor,
    wall,
    carpet,
    [[x, 48, 'lamp', accessory]],
    [
      ['board', 10, 17],
      ['picture', 90, 17],
      ['clock', 34, 15],
      [specialty, side(14), 44, opposite],
      [companion, side(72), 34],
      ['plant', side(92), 35],
      [cabinet, side(90), 81],
      [visitor, side(17), 75, opposite],
      ['plant', side(7), 89],
      ['table', side(35), 81],
      ['stool', side(26), 87]
    ],
    ['desk', 'board', 'picture', cabinet]
  ]
}

// Anchors follow the existing room's action order. They point at actual objects, including
// desk accessories. Positions are local to the room, never keyed by employee or save slot.
// Keep each room’s coordinates grouped by row in the placement table.
// oxfmt-ignore
const themes: Record<RoomKey, Theme> = {
  boss: ['parquet', 'harbor', 'rug', [[50, 47, 'mail', 'lamp']], [
    ['ship', 11, 83], ['globe', 14, 40], ['picture', 34, 17], ['clock', 58, 15],
    ['sofa', 84, 44], ['plant', 94, 67], ['table', 74, 72], ['stool', 84, 76],
    ['bookshelf', 27, 38], ['flag', 25, 61], ['flowers', 48, 19], ['post', 25, 88]
  ], ['mail', 'picture', 'sofa', 'globe']],
  service: ['stone', 'hall', 'rug-red', [[24, 47, 'bell', 'computer'], [68, 53, 'mail']], [
    ['counter', 22, 72], ['keys', 16, 17], ['clock', 65, 15], ['map', 47, 37],
    ['luggage', 88, 61], ['post', 8, 42], ['plant', 42, 79], ['sofa', 76, 84],
    ['flowers', 86, 19], ['plant', 92, 36], ['bag', 92, 84]
  ], ['bell', 'luggage', 'map', 'keys', 'clock']],
  design: ['wood', 'glass', 'rug-aqua', [[33, 46, 'palette', 'brushes'], [66, 74, 'computer', 'lamp']], [
    ['lightbox', 13, 40], ['bookshelf', 66, 34], ['fabric', 87, 46], ['easel', 16, 76],
    ['plans', 28, 79], ['board', 9, 17], ['flowers', 91, 19], ['plant', 92, 86],
    ['stool', 80, 77], ['drawers', 48, 34]
  ], ['lightbox', 'bookshelf', 'fabric', 'palette']],
  quality: ['stone', 'sky', 'rug', [[30, 49, 'book', 'computer'], [65, 47, 'lamp', 'mail']], [
    ['lightbox', 11, 39], ['telescope', 86, 40, true], ['board', 26, 17], ['orrery', 87, 80],
    ['cabinet', 8, 83], ['scales', 22, 77], ['clock', 72, 16], ['crystal', 49, 35], ['plant', 72, 82]
  ], ['lightbox', 'telescope', 'board', 'orrery']],
  production: ['slate', 'foundry', 'rug-work', [[34, 60, 'tool', 'computer'], [69, 78, 'lamp']], [
    ['bench', 13, 55], ['board', 30, 17], ['drawers', 15, 85], ['press', 77, 40],
    ['arm', 47, 36], ['server', 92, 62], ['bag', 87, 85], ['cabinet', 12, 31], ['sconce', 90, 15]
  ], ['bench', 'board', 'drawers', 'press']],
  finance: ['parquet', 'captain', 'rug-red', [[25, 66, 'book', 'lamp'], [74, 55, 'mail', 'computer']], [
    ['safe', 50, 37], ['register', 12, 38], ['cabinet', 90, 80], ['scales', 89, 37],
    ['chest', 10, 82], ['bookshelf', 29, 34], ['board', 10, 17], ['banner', 90, 16], ['drawers', 73, 85]
  ], ['book', 'safe', 'mail', 'register', 'cabinet']],
  hr: ['wood', 'town', 'rug-gold', [[30, 45, 'computer', 'lamp'], [69, 77, 'cup', 'mail']], [
    ['keys', 15, 17], ['sofa', 78, 43], ['model', 16, 76], ['coffee', 10, 38], ['plant', 94, 43],
    ['table', 51, 35], ['stool', 61, 42], ['fish', 89, 81], ['clock', 72, 15], ['plant', 30, 87]
  ], ['keys', 'sofa', 'model', 'stool']],
  manager: ['parquet', 'captain', 'rug', [[29, 46, 'computer', 'lamp'], [78, 75, 'book', 'mail']], [
    ['model', 50, 42], ['flag', 11, 37], ['plans', 90, 72], ['globe', 12, 70],
    ['map', 83, 38], ['console', 32, 85], ['clock', 37, 16], ['board', 85, 17], ['plant', 94, 41]
  ], ['model', 'flag', 'plans', 'globe']],
  knowledge: ['wood', 'library', 'rug-red', [[28, 52, 'book', 'lamp'], [70, 51, 'computer', 'cup']], [
    ['bookshelf', 50, 36], ['bookshelf', 10, 37], ['cabinet', 88, 39], ['cart', 85, 82],
    ['table', 15, 78], ['stool', 25, 82], ['plant', 7, 85], ['clock', 51, 14], ['sconce', 31, 15],
    ['sconce', 71, 15], ['drawers', 65, 85]
  ], ['book', 'bookshelf', 'cabinet', 'cart']],
  discovery: ['slate', 'sky', 'rug-aqua', [[31, 54, 'computer', 'tool'], [70, 66, 'lamp', 'computer']], [
    ['radio', 86, 39], ['hologram', 50, 39], ['bench', 14, 36], ['telescope', 14, 78],
    ['server', 90, 78], ['crystal', 31, 85], ['clock', 24, 16], ['board', 76, 17], ['bag', 77, 85]
  ], ['radio', 'hologram', 'bench', 'telescope']],
  maintenance: ['slate', 'foundry', 'rug-work', [[68, 47, 'tool', 'lamp'], [34, 77, 'computer']], [
    ['bench', 86, 51], ['plans', 42, 34], ['drawers', 23, 36], ['arm', 13, 61],
    ['bag', 12, 85], ['cabinet', 8, 36], ['press', 84, 84], ['board', 16, 18], ['clock', 53, 14]
  ], ['bench', 'plans', 'drawers', 'arm']],
  common: ['wood', 'town', 'rug-aqua', [
    [31, 42, 'computer', 'lamp'], [68, 42, 'book', 'computer'],
    [13, 59, 'lamp', 'computer'], [87, 59, 'computer', 'cup'], [13, 84, 'computer']
  ], [
    ['board', 27, 17], ['clock', 70, 15], ['plant', 9, 36], ['bookshelf', 88, 37],
    ['fish', 49, 34], ['cart', 87, 84], ['plant', 29, 87]
  ], ['computer', 'board', 'book']],
  engine: ['slate', 'foundry', 'rug-work', [[26, 52, 'computer', 'tool'], [72, 70, 'lamp']], [
    ['radio', 11, 40], ['keys', 18, 17], ['hologram', 50, 39], ['server', 88, 44],
    ['server', 76, 36], ['crystal', 90, 82], ['bench', 19, 85], ['clock', 81, 16], ['arm', 35, 33]
  ], ['radio', 'keys', 'hologram', 'server']],
  project: ['parquet', 'harbor', 'rug', [[33, 48, 'book', 'lamp'], [68, 50, 'computer', 'mail']], [
    ['board', 34, 17], ['cabinet', 12, 39], ['flag', 90, 35], ['model', 17, 79], ['map', 86, 77],
    ['plans', 31, 83], ['ship', 51, 35], ['clock', 66, 15], ['plant', 70, 86]
  ], ['board', 'cabinet', 'flag', 'model', 'map']],
  equipment: ['stone', 'foundry', 'rug-work', [[34, 49, 'tool', 'lamp'], [70, 66, 'computer']], [
    ['bench', 51, 34], ['bag', 10, 53], ['server', 85, 37], ['chest', 15, 81],
    ['arm', 87, 80], ['board', 26, 17], ['drawers', 14, 32], ['clock', 70, 15], ['plans', 29, 85]
  ], ['bench', 'bag', 'server', 'chest']],
  tea: ['wood', 'town', 'rug-cream', [[42, 44, 'cup', 'book']], [
    ['chess', 75, 41], ['coffee', 17, 37], ['sofa', 18, 71], ['fish', 87, 77],
    ['stool', 64, 46], ['stool', 86, 46], ['table', 35, 82], ['plant', 8, 87],
    ['flowers', 29, 19], ['flowers', 73, 19], ['plant', 94, 32], ['sofa', 67, 82]
  ], ['chess', 'coffee', 'sofa', 'fish']],
  lobby: ['stone', 'hall', 'rug-red', [[79, 74, 'bell', 'mail']], [
    ['clock', 50, 13], ['lift', 36, 43], ['lift', 64, 43], ['sofa', 18, 72],
    ['post', 10, 36], ['luggage', 88, 43], ['plant', 20, 37], ['plant', 78, 35],
    ['table', 34, 76], ['bag', 91, 81], ['banner', 15, 16], ['banner', 85, 16]
  ], ['clock', 'lift', 'lift', 'sofa']],
  wiring: ['slate', 'sky', 'rug-work', [[30, 55, 'lamp', 'computer'], [70, 51, 'tool', 'computer']], [
    ['server', 49, 35], ['board', 19, 18], ['bench', 86, 35], ['radio', 84, 79],
    ['arm', 13, 77], ['server', 12, 36], ['clock', 78, 15], ['cabinet', 68, 86], ['bag', 27, 83]
  ], ['server', 'board', 'bench', 'radio']],
  drawing: ['parquet', 'glass', 'rug-cream', [[34, 49, 'palette', 'brushes'], [66, 47, 'lamp', 'computer']], [
    ['lightbox', 14, 36], ['easel', 86, 42], ['plans', 91, 82], ['fabric', 15, 75],
    ['drawers', 49, 33], ['stool', 26, 83], ['flowers', 9, 19], ['picture', 90, 16], ['easel', 72, 84, true]
  ], ['lightbox', 'palette', 'easel', 'plans']],
  delivery: ['stone', 'town', 'rug-gold', [[72, 46, 'mail', 'computer'], [33, 69, 'lamp', 'typewriter']], [
    ['cabinet', 86, 34], ['bookshelf', 15, 36], ['post', 10, 77], ['counter', 76, 79],
    ['luggage', 30, 35], ['bag', 92, 82], ['plant', 49, 33], ['board', 27, 17], ['clock', 71, 16]
  ], ['mail', 'cabinet', 'bookshelf', 'post']],

  'director-design': study('parquet', 'glass', 'rug-aqua', 46, 'easel', 'plans', 'sofa', 'palette', 'fabric'),
  'director-service': study('stone', 'hall', 'rug-red', 54, 'luggage', 'cabinet', 'sofa', 'bell', 'coffee'),
  'director-discovery': study('slate', 'sky', 'rug', 42, 'telescope', 'server', 'crystal', 'computer', 'radio'),
  'director-manager': study('parquet', 'captain', 'rug-red', 50, 'ship', 'drawers', 'sofa', 'mail', 'globe'),
  'director-production': study('slate', 'foundry', 'rug-work', 55, 'arm', 'drawers', 'press', 'tool', 'plans'),
  'director-hr': study('wood', 'town', 'rug-cream', 46, 'coffee', 'cabinet', 'sofa', 'cup', 'fish'),
  'director-quality': study('stone', 'sky', 'rug-aqua', 54, 'orrery', 'bookshelf', 'scales', 'book', 'telescope'),
  'director-finance': study('parquet', 'hall', 'rug-gold', 50, 'safe', 'cabinet', 'chest', 'typewriter', 'scales'),
  'director-knowledge': study('wood', 'library', 'rug', 56, 'bookshelf', 'cart', 'sofa', 'book', 'bookshelf'),
  'director-external': study('stone', 'harbor', 'rug-aqua', 44, 'globe', 'cabinet', 'sofa', 'mail', 'map'),
  'director-maintenance': study('wood', 'foundry', 'rug-work', 56, 'bench', 'plans', 'arm', 'tool', 'radio'),
  'director-common': study('wood', 'harbor', 'rug-gold', 50, 'model', 'drawers', 'sofa', 'computer', 'flag')
}

export function themeFor(key: string): Theme {
  return lookup(themes, key, themes.common)
}

function anchor(spot: RoomInteraction, p: RoomPiece): RoomInteraction {
  const size = pieceSize(p.kindId)
  const w = p.width ?? size.width
  const h = p.height ?? size.height
  return {
    ...spot,
    zone: [p.x - w / 2, p.y - h, w, h],
    stand: [p.x, Math.min(95, Math.max(34, p.y + 5))]
  }
}

export function roomTemplate(key: string): RoomTemplate {
  const [floorStyleId, wallStyleId, carpet, stations, scenery, anchors] = themeFor(key)
  const pieces: RoomPiece[] = []
  const add = (kindId: Kind, x: number, y: number, extra?: Partial<RoomPiece>) => {
    const instanceId = `${kindId}-${pieces.length + 1}`
    pieces.push({ instanceId, kindId, x, y, ...extra })
    return instanceId
  }
  const privateOffice =
    Object.hasOwn(themes, key) && (key.startsWith('director-') || key === 'boss')
  add(carpet, privateOffice ? stations[0][0] : 50, privateOffice ? 65 : 73)
  add('mat', 50, 95)
  for (const [x, y, left, right] of stations) {
    // Reserve the middle of each desk for the seated colleague's badge and hit target.
    const dx = privateOffice ? 6.5 : 5.2
    const dy = privateOffice ? 12 : 9
    const parentId = add('desk', x, y, privateOffice ? { width: 22, height: 20 } : { width: 17 })
    add(privateOffice ? 'captain-chair' : 'chair', x, y - dy - 1, { parentId })
    add(left, right ? x - dx : x, y - dy, { parentId })
    if (right) {
      add(right, x + dx, y - dy, { parentId })
    }
  }
  for (const [kind, x, y, flip] of scenery) {
    add(kind, x, y, flip ? { flipX: true } : {})
  }
  const trim: Record<Theme[1], Kind> = {
    harbor: 'vine',
    glass: 'vine',
    captain: 'pendant',
    town: 'ivy',
    library: 'ivy',
    foundry: 'valve',
    sky: 'pendant',
    hall: 'drape'
  }
  const ornament = trim[wallStyleId]
  for (const x of [4, 96]) {
    const touches = pieces.some((p) => {
      const size = pieceSize(p.kindId)
      return size.mount === 'wall' && Math.abs(x - p.x) < (size.width + props[ornament].width) / 2
    })
    if (!touches) {
      add(ornament, x, props[ornament].height, x > 50 ? { flipX: true } : {})
    }
  }
  // Keep legacy action IDs without importing the baked desk masks or their floor boundaries.
  const available = pieces.slice()
  const interactions = roomLayout(key).interactions.flatMap((spot, i) => {
    const index = available.findIndex((p) => p.kindId === anchors[i])
    if (index === -1) {
      return []
    }
    const [piece] = available.splice(index, 1)
    return [anchor(spot, piece)]
  })
  const layout: RoomLayout = {
    spawn: [50, 91],
    walkable: [
      [1, 19],
      [99, 19],
      [99, 97],
      [1, 97]
    ],
    interactions,
    foreground: []
  }
  return { floorStyleId, wallStyleId, pieces, layout }
}
