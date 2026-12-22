import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Badge } from '../growth/Badge'
import GrowthPortrait from '../growth/Portrait'
import type { Growth } from '../growth/profile'
import { outfitCount } from '../growth/wardrobe'
import '../office.css'
import '../growth/growth.css'

function card(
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

const samples = [
  card('sample-blue', '蓝莓', '品牌与空间', 1, {
    role: '部门负责人',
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

const routes = { onPerson: () => {}, onCompany: () => {}, onTools: () => {} }

export const badges = defineFixture({
  width: 988,
  render: () => (
    <div className="yo-paper yang-growth grid grid-cols-3 items-start gap-2 p-2">
      {samples.map((p) => (
        <Badge key={p.id} card={p} {...routes} />
      ))}
      <div className="grid gap-2">
        {samples.map((p) => (
          <div key={p.id} className="flex items-end justify-around gap-2">
            <GrowthPortrait person={p} growth={p} className="size-7" />
            <GrowthPortrait person={p} growth={p} className="size-10" />
            <GrowthPortrait person={p} growth={p} className="size-12" />
            <GrowthPortrait person={p} growth={p} className="size-16" visitor />
          </div>
        ))}
      </div>
    </div>
  )
})

export const narrow = defineFixture({
  width: 336,
  render: () => (
    <div className="yo-paper yang-growth grid gap-3 p-2">
      <div className="yang-grow-book">
        <Badge card={samples[3]} {...routes} />
      </div>
      <div className="yang-grow-book">
        <Badge card={samples[1]} {...routes} />
      </div>
      <div className="grid grid-cols-3 justify-items-center gap-2">
        {Array.from({ length: outfitCount }, (_, avatar) => (
          <GrowthPortrait
            key={avatar}
            person={samples[3]}
            growth={{ ...samples[3], temporary: false, avatar }}
            large
            className="size-20"
          />
        ))}
      </div>
    </div>
  )
})

export const pair = defineFixture({
  width: 650,
  render: () => (
    <div className="yo-paper yang-growth p-2">
      <div className="yang-grow-pair">
        <Badge card={samples[0]} compact {...routes} />
        <Badge card={samples[2]} compact {...routes} />
      </div>
    </div>
  )
})
