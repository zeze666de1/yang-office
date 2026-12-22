import cubeUrl from '../../../../../../resources/yang/interface/cube.png'
import officeUrl from '../../../../../../resources/yang/interface/office.png'
import travelUrl from '../../../../../../resources/yang/interface/travel.png'
import craftUrl from '../../../../../../resources/yang/interface/craft.png'
import keepsakesUrl from '../../../../../../resources/yang/interface/keepsakes.png'

function sheet(url: string, width: number, height: number) {
  return (x: number, y: number, side: number) => ({
    url,
    width,
    height,
    rect: [x, y, side, side] as const
  })
}

const cube = sheet(cubeUrl, 1536, 1024)
const office = sheet(officeUrl, 1448, 1086)
const travel = sheet(travelUrl, 1448, 1086)
const craft = sheet(craftUrl, 1448, 1086)
const keepsakes = sheet(keepsakesUrl, 1448, 1086)

// Sample the measured artwork rather than the uneven whitespace between cells.
export const gameArtFrames = {
  cube: cube(36, 9, 466),
  cubeMail: cube(527, 9, 466),
  cubeOpen: cube(1043, 9, 466),
  cubeOk: cube(36, 503, 466),
  cubeError: cube(527, 503, 466),
  cubeCall: cube(1043, 503, 466),
  chat: office(40, 59, 293),
  group: office(381, 33, 320),
  people: office(726, 8, 354),
  mail: office(1124, 61, 287),
  answer: office(51, 406, 267),
  file: office(394, 407, 287),
  settings: office(758, 393, 293),
  wand: office(1121, 390, 296),
  department: office(9, 724, 349),
  book: office(388, 750, 303),
  tool: office(745, 742, 307),
  work: office(1115, 744, 302),
  lift: travel(44, 50, 281),
  home: travel(383, 42, 306),
  project: travel(751, 44, 303),
  gear: travel(1110, 50, 310),
  engine: travel(37, 389, 293),
  close: travel(411, 409, 260),
  back: travel(755, 396, 291),
  send: travel(1121, 395, 287),
  plus: travel(45, 758, 279),
  bell: travel(396, 755, 284),
  star: travel(752, 738, 301),
  cost: travel(1115, 748, 290),
  spark: craft(39, 56, 272),
  design: craft(383, 44, 313),
  audit: craft(752, 38, 306),
  build: craft(1117, 49, 290),
  map: craft(13, 383, 335),
  bag: craft(390, 391, 303),
  call: craft(760, 403, 283),
  search: craft(1112, 391, 306),
  attach: craft(39, 764, 280),
  check: craft(401, 766, 283),
  clock: craft(737, 735, 329),
  key: craft(1116, 744, 306),
  coffee: keepsakes(19, 12, 335),
  trophy: keepsakes(374, 17, 340),
  image: keepsakes(736, 23, 339),
  pin: keepsakes(1105, 33, 313),
  corner: keepsakes(35, 390, 302),
  folder: keepsakes(393, 396, 302),
  flag: keepsakes(767, 392, 310),
  pen: keepsakes(1109, 380, 326),
  heart: keepsakes(35, 761, 288),
  gift: keepsakes(393, 750, 299),
  shield: keepsakes(748, 743, 311),
  fairy: keepsakes(1094, 724, 344)
}

export type GameArtName = keyof typeof gameArtFrames
