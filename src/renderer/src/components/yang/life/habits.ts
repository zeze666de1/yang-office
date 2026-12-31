import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import type { OfficePerson } from '../company/roster'
import { identity } from '../scene/layout'

// Follow the scene's role order. A department survives nicknames and custom signage.
export function roleOf(person: OfficePerson) {
  if (person.departmentId === 'works' || /工务|修理|维修|^works$/i.test(person.department)) {
    return 9
  }
  const role = identity({ id: person.departmentId ?? '', department: person.department, name: '' })
  const fallback = role < 0 ? identity(person) : role
  return fallback < 0 ? 10 : fallback
}

// These are fictional break-time habits. No line implies a task, a delivery or an award.
// Three everyday habits, one lunch habit, one late habit.
type Habit = readonly [mood: string, aside: string, reply: string, ending: string]
type Routine = readonly [Habit, Habit, Habit, Habit, Habit]
const routines: readonly Routine[] = [
  [
    ['挑窗边', '窗边第二把椅子归我，第一把晒耳朵。', '晒一只耳朵也不好？', '那另一只要闹意见了。'],
    ['闻茶香', '茶好不好，鼻子先投一票。', '那嘴巴呢？', '它还在等茶凉。'],
    ['听脚步', '拖鞋的脚步声，总比皮鞋快活。', '你怎么听出来的？', '拖鞋走两步，它自己就鼓掌。'],
    ['馋热汤', '汤要趁热，舌头说它有别的意见。', '先吹一吹？', '已经在吹了，眼镜先起雾了。'],
    ['听夜风', '风从门缝进来也会吹口哨。', '曲子好听吗？', '一个调，胜在气够长。']
  ],
  [
    ['比色卡', '这两张白，一个像牛奶，一个像欠了点奶。', '你指的是哪张？', '我一转身也认不出了。'],
    ['描云边', '云倒是自由，边线说不要就不要。', '能给它勾回来吗？', '得先跟风商量商量。'],
    [
      '眯眼看画',
      '眯眼看还认得出，才算画到点子上。',
      '那我摘了眼镜试试？',
      '正好，来当我的头号观众。'
    ],
    ['配菜色', '西红柿炒蛋，红黄这对真耐看。', '再配点绿葱花？', '留白呢？盘子给我留一小圈。'],
    ['捡月色', '月亮这圈柔光，拿什么笔能画出来？', '白粉笔行不行？', '得先给我一块够大的黑板。']
  ],
  [
    ['数饼干', '这半块算一块，还是得给它找个伴？', '那我帮你吃了？', '现在倒是好数了。'],
    ['找对称', '墙上的画是歪了，还是我坐歪了？', '往左歪一点试试？', '懂了，应该调的是我的椅子。'],
    ['盯秒针', '有一秒好像走了两步。再看一圈。', '看出什么了？', '看出我白白送它一分钟。'],
    ['挑鱼刺', '鱼刺这东西，漏一根都知道。', '慢点吃嘛。', '我跟它说好了，谁都别急。'],
    ['数星星', '刚才那颗眨了两下，只能算一颗。', '两颗挨得近呢？', '那得等它俩轮流眨眼。']
  ],
  [
    ['折纸船', '船折好了，缺个能下水的茶杯。', '借你我的杯子？', '你先把茶叶捞了，船怕搁浅。'],
    ['玩纸夹', '两个回形针能不能凑副眼镜？', '镜片用什么？', '先空着，好处是永远不起雾。'],
    ['转铅笔', '笔转得很圆，落地声也很脆。', '再转一次？', '换支带橡皮的，落地轻一点。'],
    ['捏饭团', '三角饭团不乱滚，适合我。', '圆的也行吧？', '行，不过得先给它围个栏杆。'],
    ['折纸月亮', '纸月亮也能弯，轻轻捏一下。', '那满月怎么办？', '把它夹书里压一宿。']
  ],
  [
    ['拨沙漏', '沙漏翻个面，能多歇五分钟吗？', '再翻一次呢？', '那就歇到茶凉为止。'],
    ['靠椅背', '先松松肩。对，就说你呢。', '松啦，要不要再往后靠？', '打住，椅子快变躺椅了。'],
    ['盘核桃', '这一对谁也不服谁，我得端平。', '怎么分才公平？', '一手一颗，谁也不用排队。'],
    [
      '纠结甜咸',
      '甜豆花还是咸豆花？这事我真拍不了板。',
      '各来半碗？',
      '行，先说好，别盛在一个碗里。'
    ],
    ['打哈欠', '这哈欠谁传给我的？传回去。', '你先张嘴的呀。', '那我先捂上，别传到楼下。']
  ],
  [
    ['看绿萝', '新叶子卷着边，像个没睡醒的小同事。', '要不要帮它展开？', '别，给它五分钟赖个床。'],
    ['招手拼桌', '这边还有空位，带杯子来就行。', '没带杯子呢？', '那就坐这儿给我讲个笑话。'],
    ['给花取名', '这一盆叫小满，那一盆叫别再浇了。', '后一盆听话吗？', '它可听话了，得劝的是我。'],
    ['找饭搭子', '谁爱吃蛋黄？我只要蛋白。', '可我也要蛋白。', '得，再找个爱吃双黄蛋的。'],
    ['哄绿萝睡', '叶子垂下来，算它先睡着。', '明早怎么叫醒它？', '窗帘拉开一条缝，别太亮。']
  ],
  [
    [
      '挑书签',
      '电影票当书签，看到哪儿都像彩蛋。',
      '票根还留着？',
      '当然，翻书的时候还能闻到爆米花。'
    ],
    ['闻书页', '旧书的味道，像下过雨的木柜子。', '那新书呢？', '像削铅笔的早晨。'],
    ['抚平书角', '谁又拿书角当书签？哦，上次的我。', '要不要罚一下？', '罚我今天多看两页。'],
    ['护书躲汤', '书离汤碗远一点，尤其是悬疑那本。', '怕汤洒了？', '我一紧张就忘了放下勺子。'],
    [
      '舍不得合书',
      '说好再看一页，怎么又到下一章了？',
      '下一页写的啥？',
      '不说，咱俩总得有一个睡得着。'
    ]
  ],
  [
    ['听水壶', '水烧开之前那阵低鸣，像不像飞船起飞？', '目的地是哪儿？', '先绕茶杯飞一圈。'],
    ['拆解魔方', '魔方要是有撤回键就好了。', '给你个重来键吧？', '这倒简单，闭眼拧回去。'],
    ['猜电梯楼层', '我猜下一趟先往上。赌一颗薄荷糖。', '万一它不动呢？', '那就各吃一颗，算平局。'],
    ['琢磨弹簧筷', '筷子加根弹簧，夹豆子能轻松点吗？', '那松手呢？', '糟了，还得配个接豆子的网。'],
    ['看星图', '星座这套连线，我能连出一把长柄勺。', '勺子舀什么？', '银河里不是还有牛奶吗？']
  ],
  [
    [
      '心算半价',
      '第二杯半价，不买第二杯省得更多。',
      '那要不要拼一杯？',
      '可以，钱平分。珍珠也得数一数。'
    ],
    ['数茶叶', '这片叶子泡第三遍才舒展开，挺划算。', '第四遍呢？', '第四遍就全靠回忆了。'],
    ['攒零钱', '硬币在口袋里响，我就觉得有底气。', '给我听听？', '就一下，别让你听出总数来。'],
    ['盘算加蛋', '两个小蛋和一个大蛋，到底哪个赚？', '称一称？', '带壳称不算，得先剥了。'],
    ['算睡眠账', '再熬五分钟，明早得拿几分钟补？', '十分钟？', '闹钟说它一分也不借。']
  ],
  [
    ['听椅子响', '我扭头它就吱呀，回头它又不响了。', '你别回头？', '那它能给咱唱一整场。'],
    ['拧瓶盖', '这瓶盖跟我一样，脾气有点倔。', '要搭把手吗？', '等一下，我跟它再谈谈。'],
    ['弹橡皮筋', '绷紧点是高音，松手就是事故。', '小声一点？', '拿张纸巾当消音器试试。'],
    ['研究饭盒', '饭盒分三格，汤怎么老爱串门？', '饭盒竖着拿了吧？', '破案了，汤比我先坐了滑梯。'],
    ['听风扇', '风扇这段节拍，缺个敲杯子的。', '我来敲？', '好，记得挑个空杯子。']
  ],
  [
    ['看云发呆', '这朵云像只鸭子。等一下，变成荷包蛋了。', '饿了吧？', '别说，还真想给它撒点盐。'],
    ['晃脚尖', '要是地板是琴键，我能弹一整天。', '想弹哪首？', '先试试两只老虎，脚够得着。'],
    ['逗影子', '我挥左手，它还真不肯挥右手。', '换只手呢？', '一样。看来它铁了心要学我。'],
    ['想吃布丁', '饭后甜点单独占一个胃，对吧？', '装得下两份吗？', '先来一份，再问问它。'],
    ['接星光', '把星星装口袋里，走路会不会漏光？', '缝个拉链？', '那我就有一盏随身小夜灯。']
  ]
]

// Give new departments a mix of complete exchanges without inferring food preferences.
const sharedBreaks = [
  routines[0][2], // 听脚步
  routines[1][1], // 描云边
  routines[2][2], // 盯秒针
  routines[3][2], // 转铅笔
  routines[4][1], // 靠椅背
  routines[5][0], // 看绿萝
  routines[6][2], // 抚平书角
  routines[7][0], // 听水壶
  routines[9][2] // 弹橡皮筋
]

function routineFor(person: OfficePerson, seed?: number): Routine {
  const role = roleOf(person)
  const own = routines[role]
  if (role !== 10) {
    return own
  }
  const key = seed ?? Number.parseInt(englishTextHash(person.id), 16)
  const pause = (offset: number) => sharedBreaks[(key + offset) % sharedBreaks.length]
  const late = routines[Math.floor(key / sharedBreaks.length) % routines.length][4]
  return [own[key % 3], pause(1), pause(2), pause(0), late]
}

export function idleMood(person: OfficePerson, now: number) {
  // Stable per colleague, including after a rename or restart. Stagger breaks by ±20 minutes.
  const seed = Number.parseInt(englishTextHash(person.id), 16)
  const routine = routineFor(person, seed)
  const clock = new Date(now + ((seed % 41) - 20) * 60_000)
  const hour = clock.getHours()
  if (hour === 12) {
    return routine[3][0]
  }
  if (hour >= 21 || hour < 6) {
    return routine[4][0]
  }
  const turn = Math.floor(clock.getTime() / (60_000 * (47 + (seed % 19))))
  return routine[(turn + seed) % 3][0]
}

// A picked prop stays in the employee's hand. Only redirect incompatible idle actions.
const needsFreeHands = new Set([
  '拨沙漏',
  '玩纸夹',
  '转铅笔',
  '盘核桃',
  '折纸船',
  '折纸月亮',
  '捏饭团',
  '拆解魔方',
  '拧瓶盖',
  '弹橡皮筋'
])

export function fitsIdleProp(mood: string, prop?: string) {
  if (!prop || prop === 'original') {
    return true
  }
  if (mood === '比色卡') {
    return prop === 'design'
  }
  if (mood === '抚平书角' || mood === '舍不得合书') {
    return prop === 'book'
  }
  return !needsFreeHands.has(mood)
}

export function spareHabit(person: OfficePerson, spoken: ReadonlySet<string>, prop?: string) {
  const available = ([mood, text]: Habit, index: number) =>
    index < 3 && !spoken.has(text) && fitsIdleProp(mood, prop)
  return routineFor(person).find(available) ?? routines[10].find(available)
}

export function habitOf(person: OfficePerson, mood: string) {
  const own = routineFor(person)
  const routine = own.some(([name]) => name === mood) ? own : routines[10]
  const index = routine.findIndex(([name]) => name === mood)
  if (index === -1) {
    return undefined
  }
  const [, line, reply, ending] = routine[index]
  return { index, line, reply, ending }
}
