import type { Growth } from '../growth/profile'

export function card(
  id: string,
  name: string,
  department: string,
  avatar: number,
  changes: Partial<Growth>
): Growth {
  return {
    id,
    name,
    department,
    avatar,
    temporary: false,
    role: '正式员工',
    status: 'idle',
    seated: true,
    mood: '悠哉悠哉',
    trait: '爱钻研',
    reason: '每次打样都爱留一页笔记。',
    accessory: 'none',
    deliveriesKnown: true,
    aside: '',
    interests: [],
    rooms: [],
    partners: [],
    files: [],
    adopted: [],
    ...changes
  }
}

export const samples = [
  card('sample-blue', '蓝莓', '品牌与空间', 1, {
    role: '部门负责人',
    departmentId: 'design',
    status: 'working',
    mood: '正专心',
    accessory: 'star',
    trait: '挑色好手',
    reason: '喜欢在窗边对照两张色样。',
    interests: ['图稿']
  }),
  card('sample-glass', '阿镜', '质量与审计', 2, {
    bubble: '待答',
    mood: '巴望回音',
    trait: '细心派',
    reason: '两份稿子都留了签。'
  }),
  card('sample-helmet', '小扳手', '修理铺', 3, {
    departmentId: 'works',
    accessory: 'leaf',
    mood: '喜上眉梢',
    interests: ['模型']
  }),
  card('sample-fairy', '咔哒', '工务', 3, {
    temporary: true,
    role: '临时小精灵',
    accessory: 'moon',
    mood: '碰见搭档',
    trait: '喜欢结伴',
    reason: '总想带上一位搭档去送信。'
  }),
  card('sample-book', '小卷', '知识与标准', 6, {
    accessory: 'crown',
    trait: '书签收藏家',
    reason: '按颜色给笔记排了序。',
    aside: '书签夹好了，明天接着看。'
  })
]
