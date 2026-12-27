import * as z from 'zod'

export const slots = {
  hair: '发型',
  dye: '发色',
  skin: '肤色',
  coat: '衣装',
  fabric: '布色',
  glasses: '眼镜',
  visage: '眉眼',
  face: '神态',
  prop: '手持',
  pin: '挂饰'
} as const
export type LookSlot = keyof typeof slots
export const wearableLayers = ['hair', 'coat', 'glasses', 'prop', 'pin', 'action'] as const
export type WearableLayer = (typeof wearableLayers)[number]
export const lookSlots = Object.keys(slots).filter((key): key is LookSlot =>
  Object.hasOwn(slots, key)
)
export const lookSchema = z.partialRecord(
  z.enum(lookSlots),
  z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,80}$/)
    .catch('original')
)
export type Look = Partial<Record<LookSlot, string>>

export type LookOption = {
  slot: LookSlot
  id: string
  label: string
  swatch?: string
  index?: number
}

export const hairNames = [
  '星簪盘发',
  '蓝莓卷发',
  '银藤波浪',
  '铜镜短发',
  '栗色背头',
  '缎带马尾',
  '侧编麻花',
  '风吹短发',
  '胡桃卷发',
  '侧夹短发',
  '墨色碎发',
  '蝴蝶结高马尾',
  '工务安全帽',
  '领航帽',
  '栗卷齐肩',
  '麦穗短发'
]
export const coatNames = [
  '迎宾缎巾',
  '画师围裙',
  '星绣斗篷',
  '皮革工装',
  '金星西装',
  '暖橙外套',
  '藏书袍',
  '蓝铜夹克',
  '酒红马甲',
  '孔雀蓝西服',
  '麦芽背心',
  '绘图披肩',
  '工务背带裤',
  '白金礼服',
  '绯红短衫',
  '晴空连帽衫'
]

const tones = [
  ['ink', '墨蓝', '#31354e'],
  ['walnut', '栗棕', '#8b4936'],
  ['amber', '蜂蜜', '#e8a335'],
  ['ruby', '绯红', '#b43845'],
  ['ocean', '晴蓝', '#3875c7'],
  ['jade', '湖绿', '#248482'],
  ['silver', '银灰', '#c0c5da'],
  ['berry', '桑葚', '#734281']
]
const skins = [
  ['pearl', '米白', '#ffe0ce'],
  ['peach', '桃杏', '#f6bd90'],
  ['wheat', '麦芽', '#d89964'],
  ['ochre', '琥珀', '#b9734f'],
  ['chestnut', '栗子', '#915436'],
  ['cacao', '可可', '#673d31']
]
const palette = (slot: LookSlot, colors: string[][]): LookOption[] =>
  colors.map(([id, label, swatch]) => ({ slot, id, label, swatch }))
const indexed = (slot: LookSlot, names: string[]): LookOption[] =>
  names.map((label, index) => ({ slot, label, id: slot + index, index }))

export const catalogue: readonly LookOption[] = [
  ...lookSlots.map((slot) => ({
    slot,
    id: 'original',
    label: slot === 'face' ? '随心情' : slot === 'visage' ? '随性格' : '原样'
  })),
  ...indexed('hair', hairNames),
  ...palette('dye', tones),
  ...palette('skin', skins),
  ...indexed('coat', coatNames),
  ...palette('fabric', tones),
  ...palette('glasses', [
    ['none', '摘下'],
    ['round', '金丝圆镜'],
    ['square', '墨框眼镜']
  ]),
  ...palette('visage', [
    ['sweet', '甜美圆眼'],
    ['elegant', '清冷御姐'],
    ['sporty', '元气短眉'],
    ['warm', '温婉弯眉'],
    ['sunny', '阳光少年'],
    ['composed', '沉稳长眉'],
    ['keen', '利落剑眉'],
    ['mild', '温润笑眼']
  ]),
  ...palette('face', [
    ['listen', '倾听'],
    ['happy', '开朗'],
    ['work', '专注'],
    ['puzzled', '好奇'],
    ['speak', '健谈']
  ]),
  ...palette('prop', [
    ['none', '空手'],
    ['mail', '信封'],
    ['paper', '图纸'],
    ['pen', '羽毛笔'],
    ['book', '笔记本'],
    ['tool', '扳手'],
    ['design', '色卡'],
    ['bell', '服务铃'],
    ['audit', '放大镜'],
    ['gear', '齿轮'],
    ['cost', '金币'],
    ['people', '工牌'],
    ['chip', '芯片']
  ]),
  ...palette('pin', [
    ['none', '不戴'],
    ['star', '黄铜星'],
    ['leaf', '新芽'],
    ['moon', '弯月'],
    ['crown', '小王冠']
  ])
]

export function lookKey(look?: Look) {
  return lookSlots.map((slot) => look?.[slot] ?? '').join('.')
}

export function partFor(slot: LookSlot, id?: string) {
  return catalogue.find((item) => item.slot === slot && item.id === id)
}
