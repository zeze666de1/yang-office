import type { Directory } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { imageFile } from '../building/use-picture'
import { discoveries, trialRows, trialTag, withHistory, type SessionRow } from '../workshop/history'
import type { Setting } from '../workshop/preferences'
import type { Cube } from './navigation'
import type { GameArtName } from '../illustration'

type Card = {
  id: string
  at: number
  icon: GameArtName
  title: string
  note?: string
  detail?: string
  room?: string
  person?: string
  version?: Delivery
  itemId?: string
  sample?: boolean
  station?: 'gear' | 'wiring' | 'discovery'
  kind: 'tool' | 'change' | 'file' | 'report'
}

export function changes(cube: Pick<Cube, 'groups' | 'growth'>, directory: Directory) {
  const records: Card[] = []
  for (const p of cube.growth.values()) {
    if (p.createdAt) {
      records.push({
        id: `staff:${p.id}`,
        kind: 'change',
        icon: 'people',
        at: p.createdAt,
        person: p.id,
        title: `${p.name} 登记入册`,
        note: `现在 · ${p.department} · ${p.role}`
      })
    }
  }
  for (const g of cube.groups) {
    records.push({
      id: `group:${g.id}`,
      kind: 'change',
      at: g.createdAt,
      icon: 'group',
      title: `${g.name} 建群了`,
      room: g.id
    })
    for (const t of g.threads ?? []) {
      records.push({
        id: `topic:${t.id}`,
        kind: 'change',
        at: t.createdAt,
        icon: 'chat',
        title: `新话题 · ${t.title || '未命名'}`,
        note: g.name,
        room: t.id
      })
    }
    const project = directory.projects.find((p) => p.groupId === g.id)
    if (project?.archivedAt) {
      records.push({
        id: `archive:${g.id}`,
        kind: 'change',
        at: project.archivedAt,
        icon: 'book',
        title: `${project.title || g.name} 已归档`,
        detail: project.handover,
        room: g.id
      })
    }
    for (const seat of project?.released ?? []) {
      const member = cube.growth.get(seat.botId)
      const name = member?.name ?? '原成员'
      const key = [g.id, seat.sessionId, seat.at].join(':')
      records.push({
        id: `release:${key}`,
        kind: 'change',
        at: seat.at,
        icon: 'work',
        title: `${name} 交接离组`,
        note: g.name,
        detail: seat.handover,
        room: g.id,
        person: member?.id
      })
      if (seat.restoredAt) {
        records.push({
          id: `return:${key}`,
          kind: 'change',
          at: seat.restoredAt,
          icon: 'people',
          title: `${name} 回到项目`,
          note: g.name,
          room: g.id,
          person: member?.id
        })
      }
    }
  }
  return records
}

export function tools(
  rows: SessionRow[],
  files: readonly Delivery[],
  preferences: readonly Setting[] = []
) {
  // Look up owner-issued slips only. A reply is not proof a tool ran.
  const items = withHistory([], trialRows(rows), files, new Map())
  const cards: Card[] = []
  for (const item of items) {
    for (const entry of item.history ?? []) {
      const { post, turn, room, answer } = entry
      const status =
        turn.error || (turn.outcome && turn.outcome !== 'success')
          ? '未顺利完成'
          : answer
            ? '有回复'
            : '还没收到回复'
      const borrowed = post.text.includes(`】 借用${item.kind}「${item.title}」`)
      const links = preferences.filter(
        (s) =>
          s.mode === 'pin' &&
          s.personId === turn.botId &&
          s.title === item.title &&
          s.station === item.station &&
          trialTag(s) === trialTag(item)
      )
      const count = entry.files.filter((f) => f.adopted != null).length
      cards.push({
        id: `tool:${turn.operationId}`,
        kind: 'tool',
        room,
        at: post.createdAt,
        person: turn.botId,
        icon: item.station === 'wiring' ? 'tool' : 'gear',
        station: item.station,
        itemId: links.length === 1 ? links[0].id : undefined,
        title: `${turn.botName} 的${borrowed ? '借用单' : '试用单'} · ${item.title}`,
        note: count ? `${status} · 同一回合采用了 ${count} 份成品` : status,
        detail: [post.text, answer].filter(Boolean).join('\n\n')
      })
    }
  }
  return cards
}

export function reports(rows: SessionRow[], engineers: ReadonlySet<string>) {
  return discoveries(rows, engineers).flatMap((item): Card[] => {
    const report = item.report
    return report
      ? [
          {
            id: item.id,
            itemId: item.id,
            sample: !item.unavailable,
            kind: 'report',
            icon: 'spark',
            title: item.title,
            at: report.post.createdAt,
            room: report.room,
            note: `${item.source} · ${item.detail}`,
            person: item.personId,
            detail: report.answer ?? undefined,
            station: 'discovery'
          }
        ]
      : []
  })
}

export function editions(files: readonly Delivery[]): Card[] {
  return files.map((version) => ({
    id: `edition:${version.id}`,
    kind: 'file',
    at: version.adopted ?? version.recorded,
    room: version.room,
    icon: version.adopted != null ? 'star' : imageFile.test(version.filename) ? 'image' : 'file',
    title:
      version.adopted != null
        ? '这一版用上了'
        : imageFile.test(version.filename)
          ? '图稿出炉'
          : '新成品',
    version
  }))
}

export const filters = [
  ['all', '全部'],
  ['tool', '借用与试用'],
  ['image', '图稿'],
  ['adopted', '采用'],
  ['change', '变动'],
  ['report', '捡宝']
] as const
export type Filter = (typeof filters)[number][0]

export function sortFeed(feed: Card[], filter: Filter) {
  return feed
    .filter((card) => {
      if (filter === 'adopted') {
        return card.version?.adopted != null
      }
      if (filter === 'image') {
        return !!card.version && imageFile.test(card.version.filename)
      }
      return filter === 'all' || filter === card.kind
    })
    .sort((a, b) => b.at - a.at)
}

export type { Card }
