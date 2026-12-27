export type FaceManner = 'cute' | 'boss' | 'tomboy' | 'gentle' | 'sharp' | 'plain'

export type DefaultFaceLook = {
  hair: number
  dye: string
  glasses: 'none' | 'round' | 'square'
}

export type FaceStyle = {
  mannerKey: FaceManner
  manner: string
  face: number
  visage: 'sweet' | 'warm' | 'elegant' | 'sporty' | 'mild' | 'sunny' | 'keen' | 'composed'
}

const faceStyles: FaceStyle[] = [
  { mannerKey: 'cute', manner: '可爱灵动', face: 2, visage: 'sweet' },
  { mannerKey: 'boss', manner: '御姐沉稳', face: 0, visage: 'elegant' },
  { mannerKey: 'tomboy', manner: '假小子爽朗', face: 3, visage: 'sunny' },
  { mannerKey: 'gentle', manner: '温和可靠', face: 1, visage: 'mild' },
  { mannerKey: 'sharp', manner: '利落清醒', face: 2, visage: 'composed' },
  { mannerKey: 'plain', manner: '阳光憨直', face: 0, visage: 'sunny' },
  { mannerKey: 'boss', manner: '御姐沉稳', face: 1, visage: 'composed' },
  { mannerKey: 'tomboy', manner: '假小子爽朗', face: 2, visage: 'sporty' },
  { mannerKey: 'gentle', manner: '温和可靠', face: 0, visage: 'warm' },
  { mannerKey: 'sharp', manner: '利落清醒', face: 0, visage: 'elegant' },
  { mannerKey: 'plain', manner: '阳光憨直', face: 1, visage: 'mild' },
  { mannerKey: 'cute', manner: '可爱灵动', face: 0, visage: 'warm' },
  { mannerKey: 'boss', manner: '御姐沉稳', face: 0, visage: 'elegant' },
  { mannerKey: 'sharp', manner: '利落清醒', face: 3, visage: 'keen' }
]

// A manner also gets a quiet silhouette cue when no manual hair, dye, or
// glasses choice exists. Saved parts always win in quarters.ts.
const defaultLooks: Record<FaceManner, readonly DefaultFaceLook[]> = {
  cute: [
    { hair: 11, dye: 'amber', glasses: 'none' },
    { hair: 0, dye: 'walnut', glasses: 'none' },
    { hair: 1, dye: 'ink', glasses: 'none' }
  ],
  boss: [
    { hair: 14, dye: 'walnut', glasses: 'square' },
    { hair: 4, dye: 'ink', glasses: 'none' },
    { hair: 2, dye: 'silver', glasses: 'none' }
  ],
  tomboy: [
    { hair: 7, dye: 'ocean', glasses: 'none' },
    { hair: 10, dye: 'walnut', glasses: 'none' },
    { hair: 4, dye: 'ink', glasses: 'none' },
    { hair: 9, dye: 'jade', glasses: 'none' }
  ],
  gentle: [
    { hair: 8, dye: 'walnut', glasses: 'none' },
    { hair: 2, dye: 'ink', glasses: 'none' },
    { hair: 5, dye: 'amber', glasses: 'round' }
  ],
  sharp: [
    { hair: 3, dye: 'silver', glasses: 'none' },
    { hair: 6, dye: 'walnut', glasses: 'none' },
    { hair: 10, dye: 'ink', glasses: 'square' }
  ],
  plain: [
    { hair: 15, dye: 'amber', glasses: 'none' },
    { hair: 1, dye: 'ocean', glasses: 'none' },
    { hair: 8, dye: 'walnut', glasses: 'none' },
    { hair: 7, dye: 'ink', glasses: 'none' }
  ]
}

// Saved avatar numbers from wardrobe.departmentLooks. Keep both face and hair
// on the same slot even when a manner has fewer faces than hairstyles.
const dutySlots: Partial<Record<FaceManner, Record<number, number>>> = {
  cute: { 0: 1, 4: 0 }, // ops, gm
  sharp: { 1: 1, 2: 2, 7: 0 } // design, qa, eng
}

function variantIndex(avatar: number, manner: FaceManner, count: number) {
  const slot = dutySlots[manner]?.[avatar] ?? avatar
  return ((slot % count) + count) % count
}

export function faceMannerFor(trait?: string, department?: string, position?: string): FaceManner {
  const value = [trait, department, position].filter(Boolean).join(' ')
  if (/人力资源|人事|hr|people|安排岗位|交接/.test(value)) {
    return 'gentle'
  }
  if (/质量与审计|质量|审计|质审|qa|复验|独立核对|找对称|细心/.test(value)) {
    return 'sharp'
  }
  if (/爱张罗|喜欢结伴|热心|雀跃|可爱|亲和|活泼/.test(value)) {
    return 'cute'
  }
  if (/总办|管理|负责人|沉稳|慢热|细心|耐心/.test(value)) {
    return 'boss'
  }
  if (/工务|维修|修理|手痒|爽朗|假小子|行动派/.test(value)) {
    return 'tomboy'
  }
  if (/温和|念旧|搭子|照料|服务|接待|人事/.test(value)) {
    return 'gentle'
  }
  if (/较真|审计|质审|工程|研发|开发|爱钻研|挑色|调色/.test(value)) {
    return 'sharp'
  }
  return 'plain'
}

export function faceStyleFor(avatar: number, manner?: FaceManner): FaceStyle {
  if (manner) {
    const variants = faceStyles.filter((style) => style.mannerKey === manner)
    if (variants.length) {
      return variants[variantIndex(avatar, manner, variants.length)]
    }
  }
  return faceStyles[((avatar % faceStyles.length) + faceStyles.length) % faceStyles.length]
}

export function defaultFaceLookFor(avatar: number, manner?: FaceManner): DefaultFaceLook {
  const variants = defaultLooks[manner ?? 'plain']
  return variants[variantIndex(avatar, manner ?? 'plain', variants.length)]
}

export function faceStyleSamples() {
  return faceStyles.slice(0, 6)
}
