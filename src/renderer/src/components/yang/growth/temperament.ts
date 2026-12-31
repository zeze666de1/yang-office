import type { OfficePerson } from '../company/roster'
import { stateOf } from '../scene/layout'
import { habitOf, idleMood } from '../life/habits'
import { canBanter, voice } from '../life/stories'
import type { Edition, Experience, Partner } from './profile'

function proof(file: Edition) {
  return { room: file.room, file: file.id, label: `${file.id.slice(0, 8)} · ${file.filename}` }
}

// A single reply can deliver a whole set. Count that turn once per craft, keeping
// the newest adopted edition as a link back to the actual work.
export function workHabits(adopted: Edition[]) {
  const turns = new Map<string, Edition>()
  const crafts = new Map<string, Map<string, Edition>>()
  for (const file of adopted) {
    const key = JSON.stringify([file.room, file.operation])
    if (!turns.has(key)) {
      turns.set(key, file)
    }
    const examples = crafts.get(file.craft) ?? new Map<string, Edition>()
    if (!examples.has(key)) {
      examples.set(key, file)
    }
    crafts.set(file.craft, examples)
  }
  const recurring = [...crafts]
    .filter(([, examples]) => examples.size > 1)
    .map(([craft, examples]) => ({
      craft,
      count: examples.size,
      examples: [...examples.values()].slice(0, 2)
    }))
    .sort((a, b) => b.count - a.count)
  return { turns: [...turns.values()], recurring }
}

export function temperament(
  person: OfficePerson,
  turns: Edition[],
  partners: Partner[],
  rooms: Experience[],
  fileCount = 0
) {
  if (partners[0]?.rooms.length > 1) {
    return {
      trait: '念旧搭子',
      evidence: partners[0].rooms.slice(0, 2).map((room) => ({ room: room.id, label: room.name })),
      reason: `和${partners[0].name}在 ${partners[0].rooms.length} 个群或话题里都留过作品。`
    }
  }
  const interests = [...new Set(turns.map((file) => file.craft))]
  if (interests.length > 1) {
    return {
      trait: '爱跨界',
      evidence: interests.slice(0, 3).flatMap((craft) => {
        const file = turns.find((v) => v.craft === craft)
        return file ? [proof(file)] : []
      }),
      reason: `用上过不同类型的作品，有${interests.slice(0, 3).join('、')}。`
    }
  }
  if (turns.length > 1) {
    return {
      trait: '爱钻研',
      evidence: turns.slice(0, 2).map(proof),
      reason: `有 ${turns.length} 轮交回的${interests[0]}被采用。`
    }
  }
  const lead = rooms.find((r) => r.lead)
  if (lead) {
    return {
      trait: '爱张罗',
      evidence: [{ room: lead.id, label: lead.name }],
      reason: `担任「${lead.name}」主责。`
    }
  }
  if (partners.length) {
    return {
      trait: '喜欢结伴',
      evidence: [{ room: partners[0].rooms[0].id, label: partners[0].rooms[0].name }],
      reason: `在「${partners[0].rooms[0].name}」和${partners[0].name}都留过作品。`
    }
  }
  return turns.length
    ? {
        trait: voice(person)[0],
        evidence: [proof(turns[0])],
        reason: '头一轮作品用上了，往后再看看我的拿手活。'
      }
    : {
        trait: voice(person)[0],
        reason: fileCount
          ? `成品柜里有 ${fileCount} 份关联留版，可在「作品」里查看。`
          : '刚亮相，等几件作品和老搭档来添故事。'
      }
}

export function feeling(
  person: OfficePerson,
  adopted: Edition[],
  files: Edition[],
  now: number,
  sharedAt?: number
): string {
  if (person.status === 'unknown') {
    return '等重连'
  }
  if (person.status === 'paused') {
    return '暂停中'
  }
  if (person.status === 'permission' || person.bubble === '待授权') {
    return '等你点头'
  }
  if (person.bubble) {
    return '巴望回音'
  }
  if (person.status === 'unconfirmed' || person.status === 'unverifiable') {
    return '等核实'
  }
  if (stateOf(person.status) === 'blocked') {
    if (person.status === 'failed' && adopted.length) {
      return '挂念中'
    }
    return person.status === 'failed' || person.status === 'error' ? '有点泄气' : '挂念中'
  }
  if (stateOf(person.status) === 'busy' || person.status === 'monitoring') {
    return '正专心'
  }
  if (!canBanter(person)) {
    return '等核实'
  }
  const recent = (at?: number | null) => at != null && at <= now && now - at < 3_600_000
  if (recent(adopted[0]?.adopted)) {
    return '喜上眉梢'
  }
  if (recent(sharedAt)) {
    return '碰见搭档'
  }
  if (recent(files[0]?.recorded)) {
    return '松了口气'
  }
  return idleMood(person, now)
}

export function flavor(
  person: OfficePerson,
  mood: string,
  interests: string[],
  partner?: Partner,
  trait?: string
) {
  if (!canBanter(person)) {
    return ''
  }
  if (mood === '喜上眉梢') {
    const [craft = '作品', other] = interests
    if (trait === '爱钻研') {
      return `又有${craft}用上啦。把上回那份也翻出来比比？`
    }
    if (other) {
      return `${craft}用上啦！下回想把${other}也搭进去试试。`
    }
    if (partner) {
      return trait === '爱张罗'
        ? `${craft}用上了！下回想请${partner.name}先挑挑毛病。`
        : `${craft}用上啦！真想和${partner.name}击个掌。`
    }
    return `这版${craft}用上了！嘿，嘴角压不住。`
  }
  if (mood === '松了口气') {
    if (partner) {
      return `交完啦。要不去问问${partner.name}想喝什么？`
    }
    if (interests[0]) {
      return `稿子收好了。正好有空再瞧瞧以前用上的${interests[0]}。`
    }
    return '稿子进柜，伸个懒腰。键盘都要长我手上了。'
  }
  if (mood === '碰见搭档' && partner) {
    return partner.rooms.length > 1
      ? `又瞧见${partner.name}的稿子！下回得给老搭子留个座。`
      : `瞧见${partner.name}的稿子了！哪天一起喝杯茶？`
  }
  const habit = habitOf(person, mood)
  if (habit && partner && habit.index === 0) {
    return `想叫${partner.name}一起${mood}。一个人哪有两个人有意思？`
  }
  if (habit?.index === 1 && interests.length) {
    return interests.length > 1
      ? `下回想把${interests[0]}和${interests[1]}配一配。`
      : `上回那份${interests[0]}真用上了。要不翻出来再瞧瞧？`
  }
  return habit?.line ?? voice(person)[1]
}
