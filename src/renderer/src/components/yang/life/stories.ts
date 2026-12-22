import type { Growth } from '../growth/profile'
import { stateOf, type Person } from '../scene/layout'
import { habitOf, roleOf } from './habits'
import type { useLifePreferences } from './preferences'

// Use the scene's role order. A renamed colleague keeps their department's voice.
const voices = [
  [
    '热心',
    '风这么好，给窗边那把椅子取个名字吧。',
    '海景一号？',
    '成。下雨的时候叫水帘洞。',
    '坐哪儿最舒服？',
    '靠窗第二把。第一把刚好晒到左边耳朵。'
  ],
  [
    '挑色中',
    '我想把电梯按钮涂成布丁色。',
    '那我肯定按两次。',
    '还得加一行小字，禁止用勺。',
    '最怕哪句话？',
    '「你自由发挥。」这话后边通常还跟着半页。'
  ],
  [
    '较真',
    '谁说这包饼干有十二块的？',
    '碎的也算吧？',
    '那恐怕得有三十七块。',
    '放假也爱找茬？',
    '偶尔。拼图缺一片，我能把猫劝回案发现场。'
  ],
  [
    '手痒',
    '饼干要是能榫卯拼接就好了。',
    '拼个小房子？',
    '嗯。饿了先拆阳台。',
    '想做个什么小玩意？',
    '能自己翻面的烤红薯架。得先借我俩红薯。'
  ],
  [
    '偷闲',
    '今天茶水间的事归我拍板。',
    '几颗糖？',
    '这个归你。我的权限只到喝。',
    '你来定，先干啥？',
    '先把椅背调好。老板，你肩膀都快挨到耳朵了。'
  ],
  [
    '爱凑热闹',
    '窗台的绿萝，算不算咱们楼龄最长的？',
    '那得给它发工牌。',
    '还得算上它在水杯里那三个分身。',
    '喜欢跟谁搭伙？',
    '爱吃蛋黄的。我只想要蛋白，俩人刚好。'
  ],
  [
    '慢热',
    '老板，上次那个……上次到底是哪次？',
    '就天气特别好的那次！',
    '好，范围缩到春夏秋冬了。',
    '书里夹过什么？',
    '一张电影票。现在连电影名都褪了，爆米花味还在。'
  ],
  [
    '好奇',
    '给杯子装个铃铛，水凉了就响，怎么样？',
    '要是开会的时候响呢？',
    '那就让它小声叹口气。',
    '最想发明啥？',
    '能找东西的望远镜。先让它找找我的望远镜。'
  ],
  [
    '心算中',
    '第二杯半价，谁跟我拼？',
    '我喝第二杯！',
    '可以，咱俩各喝一半第二杯。',
    '什么最值得买？',
    '舒服的拖鞋。一天穿八小时，按脚趾平摊更划算。'
  ],
  [
    '跃跃欲试',
    '茶水间的椅子要不要加个倒车铃？',
    '我看加个刹车更要紧。',
    '对。尤其是有人想坐着滑去食堂的时候。',
    '修什么最费劲？',
    '修一把不肯响给我听的椅子。我一转身它就吱呀。'
  ],
  [
    '放空',
    '云看着像一只踩着风火轮的鸭子。',
    '哪一朵？',
    '刚才还有。现在像荷包蛋了。',
    '想要什么魔法？',
    '让电梯每次都停在我这层。进门不用跑。'
  ]
] as const

export function voice(person: Person & { mood?: string; aside?: string }) {
  const base = voices[roleOf(person)]
  const story = person.mood && person.aside && habitOf(person, person.mood)
  return story && story.line === person.aside
    ? ([base[0], story.line, story.reply, story.ending, base[4], base[5]] as const)
    : base
}

export function localDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

type Settings = ReturnType<typeof useLifePreferences>
export type Scene = {
  first: Person
  other?: Person
  text: string
  reply: string
  ending: string
  roomId?: string
  disagreement?: string
}

export function canBanter(person: Person): boolean {
  return (
    !person.bubble &&
    !person.followUpId &&
    (!person.status ||
      ['idle', 'ready', 'inactive', 'done', '在线', '空闲', '就绪'].includes(person.status))
  )
}

export function lifeAt(people: Person[], settings: Settings, now: number) {
  const day = localDay(new Date(now))
  const urgent = people.some(
    (p) =>
      p.bubble?.trim() || p.followUpId || (stateOf(p.status) === 'blocked' && p.status !== 'paused')
  )
  const available = people.filter((p) => p.id && !settings.muted.includes(p.id) && canBanter(p))
  const host = available.find((p) => roleOf(p) === 9) ?? available.find((p) => roleOf(p) === 3)
  const critic = available.find((p) => roleOf(p) === 2 && p.id !== host?.id)
  const last = settings.chess
  const since = last ? day - last.day : Infinity
  const ongoing = last && (since === 0 || since === 1) ? last : undefined
  const first = ongoing
    ? available.find((p) => p.id === ongoing.players[0])
    : (host ?? available.find((p) => p.id !== critic?.id))
  const other = ongoing
    ? available.find((p) => p.id === ongoing.players[1])
    : (critic ?? available.find((p) => p.id !== first?.id))
  const chess =
    first && other && first.id !== other.id
      ? { first, other, rule: ongoing?.rule, sequel: since === 1 }
      : null
  return { available, day, urgent, chess }
}

export function chessScene(table: NonNullable<ReturnType<typeof lifeAt>['chess']>): Scene {
  const { first, other, rule, sequel } = table
  const lines = !rule
    ? [
        '老板评评理，我手碰了一下马，就得走吗？',
        '一下？你都把它拎起来了。',
        '行吧，马走日。我走去买奶茶。'
      ]
    : sequel
      ? rule === 'touch'
        ? [
            '昨天说手碰了得走。看，我今天带了双筷子。',
            '门口的纸条改了。筷子也算。',
            '那我的机械臂呢？'
          ]
        : [
            '昨天让悔一步，今天还算数吧？',
            '算。先说好，不能悔到昨天。',
            '好险，我差点把早餐也退了。'
          ]
      : rule === 'touch'
        ? ['好好好，碰了就得走。', '这回可有老板作证。', '我先去餐厅借点东西，明天见。']
        : ['这回能悔一步！', '就一步，别顺手把我的车也拿走。', '那今天先到这儿。明天接着来。']
  return { first, other, text: lines[0], reply: lines[1], ending: lines[2] }
}

export function gossip(
  people: Person[],
  slot: number,
  growth?: ReadonlyMap<string, Growth>
): Scene {
  const first = people[slot % people.length]
  const card = growth?.get(first.id)
  const turn = Math.floor(slot / people.length)
  if (card && turn % 3 !== 2) {
    const partner = card.partners.find((p) => people.some((other) => other.id === p.id))
    const other = people.find((p) => p.id === partner?.id)
    if (partner && other) {
      const shared = partner.rooms[turn % partner.rooms.length]
      return {
        first,
        other,
        roomId: shared.id,
        text:
          partner.rooms.length > 1
            ? '又碰上你这位老搭子了。下回咱俩还坐一桌？'
            : '上次咱俩都往柜里放了稿子。下回想先翻哪份？',
        reply:
          partner.rooms.length > 1
            ? '行，先说好，「最后一版」这个名字只许用一次。'
            : '先看你那份。我自己的字，我闭着眼都知道放歪在哪儿。',
        ending: '我想先把这次要做什么说清楚，再挑旧稿。',
        disagreement: '好吧，那先听你的。可别直接把旧日期也搬过来。'
      }
    }
    const adopted = card.adopted.find((file) => card.rooms.some((room) => room.id === file.room))
    if (adopted) {
      return {
        first,
        roomId: adopted.room,
        text: `柜里有份${adopted.craft}真用上了。下次先看旧稿，你说呢？`,
        reply: '',
        ending: '就看一眼。省下找尺寸的时间，拿来挑错字。',
        disagreement: '也对，先听新要求。旧稿留着当压纸石。'
      }
    }
  }
  const [, text, reply, ending] = voice(card && turn % 3 !== 2 ? card : first)
  const offset = 1 + (Math.floor(slot / people.length) % Math.max(1, people.length - 1))
  const other = people[(slot + offset) % people.length]
  return { first, other: other.id !== first.id ? other : undefined, text, reply, ending }
}
