import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { emptyDirectory } from '../../../../../shared/yang-company/directory'
import { Maintenance } from '../company/maintenance'
import type { CompanyEntry } from '../company'
import type { Navigate } from '../building/places'
import type { Workshop, WorkshopItem, WorkshopStation } from './use-workshop'
import { WorkshopContent } from './index'
import { staffSuggestions } from './remarks'
import '../office.css'

const items: WorkshopItem[] = [
  {
    id: 'skill:a',
    title: '班前演练双稿核对',
    kind: '技能',
    station: 'gear',
    detail: '已关联项目',
    source: '培训项目 · 样例',
    description: '核对讲师稿和投屏页的分段时长、轮次与勾选项。',
    candidates: ['demo-1', 'demo-2'],
    adopted: false
  },
  {
    id: 'skill:b',
    title: '空间对象交接',
    kind: '技能',
    station: 'gear',
    detail: '已装 · 引擎匹配',
    source: '个人目录',
    adopted: false
  },
  {
    id: 'kit:c',
    title: '投影检查套件',
    kind: '插件',
    station: 'gear',
    detail: '待授权',
    source: '示例',
    adopted: false,
    unavailable: true
  },
  {
    id: 'wiring:a',
    title: '演练校核',
    kind: '主机服务',
    station: 'wiring',
    detail: '缺少密钥',
    source: '主机 · HTTP',
    needsOwner: true,
    unavailable: true,
    adopted: false
  },
  {
    id: 'wiring:b',
    title: '样件目录',
    kind: '连接器',
    station: 'wiring',
    detail: '已配置 · 连接待核',
    source: '示例',
    adopted: false
  }
]
const people = ['打样员', '编审员'].map((name, i) => ({
  id: `demo-${i + 1}`,
  name,
  seated: true,
  department: '试制组',
  profile: { departmentId: 'production', position: 'member', employment: 'regular' },
  agent: 'codex'
}))
const room = {
  name: '隔离演练群',
  id: 'room',
  members: people.map((person) => ({ botId: person.id })),
  replyMode: { kind: 'bot', botId: people[0].id }
}
const store = {
  bot: people[0],
  items,
  loading: false,
  company: { people, bots: people, groups: [room], directory: { projects: [] }, state: 'ready' },
  main: room,
  room,
  rows: [],
  deliveries: [],
  news: { data: { hasEarlier: false } },
  channel: {},
  problems: [],
  unresolved: []
} as unknown as Workshop

function render(station: WorkshopStation, itemId?: string, source = store, go?: Navigate) {
  const noop = () => undefined
  return (
    <div className="yo-paper flex min-w-0 flex-col bg-background text-foreground">
      <WorkshopContent
        store={source}
        station={station}
        itemId={itemId}
        choose={noop}
        changePerson={noop}
        changeRoom={noop}
        go={go ?? noop}
        onPerson={noop}
        onProject={noop}
      />
    </div>
  )
}

export const desktop = defineFixture({
  width: 940,
  render: () => render('gear'),
  interact: (frame) => {
    Array.from(frame.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('拿个样件试试'))
      ?.click()
  }
})
export const phone = defineFixture({ width: 360, render: () => render('wiring') })
export const unavailable = defineFixture({ width: 720, render: () => render('wiring', 'wiring:a') })
export const empty = defineFixture({ width: 360, render: () => render('discovery') })

const sample = {
  id: 'sample-1',
  filename: '演练投影校对.pdf',
  author: people[0].name,
  room: room.id,
  person: people[0].id,
  operation: 'sample-op',
  bytes: 100,
  original: 'fixture',
  recorded: 1782888888000,
  adopted: 1782888899000
}
const trial = {
  room: room.id,
  post: { sequence: 7, createdAt: sample.recorded, groupId: room.id },
  turn: {
    botId: people[0].id,
    botName: people[0].name,
    operationId: sample.operation,
    outcome: 'success',
    reply: '校对结果见附件。'
  },
  answer: '校对结果见附件。',
  files: [sample],
  calls: [],
  trial: true
}
const used = {
  ...store,
  deliveries: [sample],
  items: [{ ...items[0], adopted: true, history: [trial] }, ...items.slice(1)]
} as unknown as Workshop
export const suggestion = defineFixture({
  width: 780,
  render: () => {
    const note = {
      room: trial.room,
      turn: trial.turn,
      answer: '我建议给「班前演练双稿核对」加个对照按钮，投屏稿改过的轮次可以直接翻回讲师稿。',
      post: { ...trial.post, author: { kind: 'owner' }, text: '核对这份演练材料' }
    }
    const source = staffSuggestions(items, [note] as unknown as Workshop['rows'], people[0].id)
    return render('gear', 'skill:a', { ...store, items: source })
  },
  interact: (frame) => {
    if (!frame.querySelector('blockquote')?.textContent?.includes('对照按钮')) {
      throw new Error('未显示同事原话。')
    }
  }
})
export const improvement = defineFixture({
  width: 940,
  render: () => render('gear', 'skill:a', used),
  interact: async (frame) => {
    frame.querySelector('summary')?.click()
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
})
export const piece = defineFixture({
  width: 360,
  render: () => (
    <div className="grid h-[780px] [&>div]:min-h-0">{render('gear', 'skill:a', used)}</div>
  ),
  interact: async (frame) => {
    Array.from(frame.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('摆到工位上'))
      ?.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const shell = frame.querySelector('.yw-shell')
    if (shell) {
      shell.scrollTop = shell.scrollHeight
    }
  }
})

function HandoffExample() {
  const [entry, setEntry] = useState<CompanyEntry>()
  const staff = [
    ...people,
    { id: 'demo-gm', name: '总经理' },
    { id: 'demo-art', name: '品牌与空间总监' },
    { id: 'demo-works', name: '工务总监' }
  ]
  const directory = emptyDirectory()
  const origin = { ...room, members: staff.map((b) => ({ botId: b.id })) }
  const company = {
    ...used.company,
    groupsLoaded: true,
    groups: [origin],
    directory,
    bots: staff,
    people: staff.map((p, i) => ({
      ...p,
      nativeName: p.name,
      seated: true,
      department: i < 2 ? '试制组' : p.name,
      profile: {
        departmentId: ['production', 'production', 'gm', 'design', 'works'][i],
        employment: 'regular',
        position: i < 2 ? 'member' : 'director'
      }
    }))
  } as unknown as Workshop['company']
  if (!entry) {
    return render('gear', 'skill:a', { ...used, company }, (action, target) => {
      if (action === 'maintenance') {
        setEntry(target?.entry)
      }
    })
  }
  const noop = () => undefined
  return (
    <fieldset disabled className="yo-paper bg-background p-3 text-foreground">
      <Maintenance source={entry} company={company} inspect={noop} hire={noop} onProject={noop} />
    </fieldset>
  )
}
export const handoff = defineFixture({
  width: 780,
  render: () => <HandoffExample />,
  interact: async (frame) => {
    Array.from(frame.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('带去请总经理审批'))
      ?.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const body = frame.querySelector('textarea')?.value
    if (
      !body ||
      !['第 7 条', '品牌与空间总监', '工务总监', '原话题'].every((fragment) =>
        body.includes(fragment)
      )
    ) {
      throw new Error('工务间未完整接到来源、使用部门和分工。')
    }
  }
})
