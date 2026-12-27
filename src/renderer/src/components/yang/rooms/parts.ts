import floors from '../../../../../../resources/yang/rooms/parts-floors.png'
import windows from '../../../../../../resources/yang/rooms/parts-windows.png'
import walls from '../../../../../../resources/yang/rooms/parts-walls.png'
import furniture from '../../../../../../resources/yang/rooms/parts-furniture.png'
import ornaments from '../../../../../../resources/yang/rooms/parts-ornaments.png'
import instruments from '../../../../../../resources/yang/rooms/parts-instruments.png'
import textiles from '../../../../../../resources/yang/rooms/parts-textiles.png'
import hotel from '../../../../../../resources/yang/rooms/parts-hotel.png'
import trim from '../../../../../../resources/yang/rooms/parts-trim.png'
import type { PieceSize, RoomLayer } from './module-types'

type Source = Pick<RoomLayer, 'url' | 'sheet' | 'rect'>
type Swatch = Source & { label: string }
type Prop = Swatch & PieceSize

// The sheets keep their native resolution. Share the same source pixel bounds with Pixi and CSS.
function atlas(url: string, w: number, h: number) {
  return (label: string, rect: RoomLayer['rect']): Swatch => ({ url, sheet: [w, h], rect, label })
}

const floor = atlas(floors, 1536, 1024)
export const surfaces = {
  wood: floor('蜜糖橡木', [2, 2, 764, 508]),
  stone: floor('象牙石砖', [770, 2, 764, 508]),
  parquet: floor('琥珀拼花', [2, 514, 764, 508]),
  slate: floor('蓝钢岩板', [770, 514, 764, 508])
}

function band(url: string, row: number, label: string) {
  return atlas(url, 2172, 724)(label, [1, 181 * row + 3, 2170, 175])
}

export const facades = {
  harbor: band(windows, 0, '港湾拱窗'),
  glass: band(windows, 1, '向日葵彩窗'),
  captain: band(windows, 2, '领航舷窗'),
  town: band(windows, 3, '蓝帘街景'),
  library: band(walls, 0, '藏书阁'),
  foundry: band(walls, 1, '黄铜轮机'),
  sky: band(walls, 2, '星轨观测廊'),
  hall: band(walls, 3, '白石门厅')
}

function sprites(url: string, w = 1254, h = 1254) {
  const source = atlas(url, w, h)
  return (
    label: string,
    mount: PieceSize['mount'],
    width: number,
    height: number,
    rect: RoomLayer['rect']
  ): Prop => ({ ...source(label, rect), width, height, mount })
}

const oak = sprites(furniture, 1536, 1024)
const small = sprites(ornaments)
const machine = sprites(instruments)
const cloth = sprites(textiles, 1536, 1024)
const guest = sprites(hotel)
const accent = sprites(trim, 1536, 1024)
export const props = {
  desk: oak('橡木书桌', 'floor', 14, 15, [56, 90, 272, 223]),
  chair: oak('转椅', 'floor', 6, 12, [116, 406, 152, 243]),
  lamp: small('黄铜台灯', 'table', 4.8, 8, [52, 29, 224, 262]),
  plant: small('常青盆栽', 'floor', 8, 13, [34, 341, 246, 270]),
  bookshelf: oak('藏书架', 'floor', 13, 24, [69, 678, 255, 318]),
  picture: small('港湾油画', 'wall', 10, 15, [19, 647, 278, 278]),
  rug: cloth('深海星毯', 'rug', 37, 23, [84, 27, 600, 245]),
  tool: small('工具箱', 'table', 5.8, 7.5, [659, 43, 248, 235]),
  cabinet: oak('档案柜', 'floor', 8, 19, [479, 718, 164, 274]),
  table: oak('圆桌', 'floor', 13, 17, [830, 69, 253, 259]),
  computer: small('秘能终端', 'table', 6.1, 9, [366, 53, 214, 232]),
  board: small('软木贴板', 'wall', 12, 15, [342, 673, 256, 233]),
  sofa: oak('会客沙发', 'floor', 20, 18, [1153, 404, 374, 236]),
  clock: small('星芒挂钟', 'wall', 7, 11, [665, 656, 233, 257]),
  'captain-chair': oak('领航椅', 'floor', 9, 17, [464, 361, 216, 290]),
  stool: oak('小圆凳', 'floor', 6, 10, [855, 417, 183, 219]),
  counter: oak('迎宾柜台', 'floor', 23, 20, [752, 737, 379, 233]),
  console: oak('黄铜指挥台', 'floor', 22, 20, [397, 85, 355, 229]),
  bench: oak('装配工作台', 'floor', 18, 18, [1178, 82, 324, 233]),
  drawers: oak('抽屉柜', 'floor', 15, 17, [1181, 725, 320, 253]),
  mail: small('橙色信封', 'table', 4.5, 4.5, [980, 98, 231, 159]),
  flowers: small('窗台花箱', 'wall', 10, 10, [331, 379, 281, 211]),
  book: small('摊开的书', 'table', 6, 5.5, [638, 382, 290, 214]),
  bell: small('迎宾铃', 'table', 4.3, 6, [987, 371, 218, 214]),
  banner: small('蓝金挂旗', 'wall', 8, 12, [969, 667, 257, 234]),
  sconce: small('船舱壁灯', 'wall', 5, 9.5, [49, 968, 201, 256]),
  trophy: small('锦标奖杯', 'table', 5, 8, [359, 968, 220, 260]),
  brushes: small('彩笔筒', 'table', 4, 6.5, [664, 968, 223, 257]),
  cup: small('热茶', 'table', 4.5, 6.5, [971, 957, 237, 263]),
  easel: machine('画架', 'floor', 13, 24, [40, 7, 236, 299]),
  lightbox: machine('双稿灯箱', 'floor', 15, 22, [333, 15, 283, 290]),
  telescope: machine('黄铜望远镜', 'floor', 14, 24, [674, 13, 234, 292]),
  scales: machine('天平', 'floor', 12, 20, [975, 13, 245, 284]),
  arm: machine('机械臂', 'floor', 15, 24, [34, 327, 257, 283]),
  press: machine('蒸汽压机', 'floor', 18, 26, [345, 332, 264, 274]),
  safe: machine('保险库', 'floor', 14, 22, [667, 345, 233, 260]),
  register: machine('收款机', 'floor', 12, 16, [960, 335, 277, 269]),
  hologram: machine('全息投影台', 'floor', 15, 26, [44, 644, 224, 277]),
  radio: machine('无线电台', 'floor', 13, 19, [343, 651, 254, 258]),
  server: machine('引擎机柜', 'floor', 10, 25, [706, 647, 155, 270]),
  crystal: machine('紫水晶塔', 'floor', 11, 24, [1004, 640, 186, 278]),
  ship: machine('远航帆船', 'floor', 15, 23, [20, 954, 272, 283]),
  orrery: machine('星图仪', 'floor', 13, 24, [360, 949, 225, 293]),
  globe: machine('地球仪', 'floor', 11, 22, [678, 958, 203, 282]),
  typewriter: machine('黄铜打字机', 'table', 7, 8, [952, 978, 284, 252]),
  'rug-red': cloth('枫红星毯', 'rug', 39, 24, [853, 27, 599, 245]),
  'rug-gold': cloth('琥珀地毯', 'rug', 37, 22, [77, 308, 614, 228]),
  'rug-aqua': cloth('湖蓝地毯', 'rug', 38, 22, [846, 308, 612, 228]),
  'rug-work': cloth('车间警戒垫', 'rug', 40, 22, [83, 577, 603, 222]),
  'rug-cream': cloth('奶油地毯', 'rug', 39, 22, [838, 577, 628, 222]),
  mat: cloth('迎宾脚垫', 'rug', 17, 9, [166, 833, 436, 169]),
  luggage: guest('行李车', 'floor', 11, 22, [53, 6, 207, 305]),
  keys: guest('房卡柜', 'wall', 11, 16, [333, 16, 275, 279]),
  lift: guest('玻璃电梯', 'floor', 18, 29, [647, 4, 273, 301]),
  post: guest('飞翼邮筒', 'floor', 9, 16, [977, 16, 244, 290]),
  cart: guest('书车', 'floor', 12, 18, [19, 336, 273, 284]),
  plans: guest('图纸筒', 'floor', 7, 17, [382, 323, 168, 290]),
  model: guest('总部模型', 'floor', 16, 21, [637, 324, 294, 283]),
  chest: guest('宝石箱', 'floor', 11, 18, [991, 341, 216, 260]),
  bag: guest('装备包', 'floor', 9, 12, [23, 661, 268, 232]),
  fish: guest('金鱼缸', 'floor', 13, 19, [323, 628, 293, 301]),
  coffee: guest('咖啡机', 'floor', 14, 22, [644, 639, 268, 290]),
  chess: guest('棋桌', 'floor', 14, 19, [956, 643, 287, 270]),
  fabric: guest('样布架', 'floor', 14, 19, [23, 977, 270, 252]),
  flag: guest('调度旗', 'floor', 10, 17, [346, 947, 256, 296]),
  palette: guest('调色盘', 'table', 6, 7, [630, 960, 268, 266]),
  map: guest('航海图架', 'floor', 14, 23, [966, 943, 259, 301]),
  ivy: accent('常春藤石柱', 'wall', 3.8, 23, [620, 24, 110, 652]),
  drape: accent('流苏帘', 'wall', 4.2, 23, [797, 23, 125, 654]),
  vine: accent('花藤吊灯', 'wall', 4.1, 23, [977, 21, 141, 626]),
  valve: accent('铜管阀门', 'wall', 3.4, 25, [1176, 21, 92, 657]),
  pendant: accent('蓝晶风铃', 'wall', 3.5, 21, [1348, 20, 120, 638])
}

export type Kind = keyof typeof props
export const threshold = atlas(textiles, 1536, 1024)('门槛', [853, 864, 598, 120])
const edge = atlas(trim, 1536, 1024)
export const edging = {
  wood: [edge('木柱', [276, 77, 57, 549]), edge('黄铜条', [22, 805, 1492, 38])],
  stone: [edge('砖柱', [96, 64, 56, 570]), edge('石栏', [22, 734, 1492, 32])],
  parquet: [edge('铜柱', [444, 41, 90, 617]), edge('铆钉栏', [22, 882, 1492, 41])],
  slate: [edge('管线', [472, 78, 34, 534]), edge('防护栏', [22, 963, 1492, 30])]
} as const

export function lookup<T>(items: Record<string, T>, key: string | undefined, fallback: T): T {
  return key && Object.hasOwn(items, key) ? items[key] : fallback
}

export function pieceSize(kindId: string): PieceSize {
  const { width, height, mount } = lookup(props, kindId, props.cabinet)
  return { width, height, mount }
}

function choices(collection: Record<string, Swatch>): readonly { id: string; label: string }[] {
  return Object.entries(collection).map(([id, { label }]) => ({ id, label }))
}

export const floorStyles = choices(surfaces)
export const wallStyles = choices(facades)
export const pieceKinds = choices(props)
