import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  discoveryText,
  type DiscoveryBridge,
  type DiscoveryResult
} from '../../../../../shared/yang-discovery'
import { dayOf, discoveries, type SessionRow } from './history'
import type { Workshop } from './use-workshop'
import { WorkshopContent } from './index'
import '../office.css'

const crew = ['检索员星星', '打样员林林'].map((name, i) => ({
  id: `example-${i}`,
  name,
  department: '制样组',
  seated: true,
  agent: 'codex',
  profile: { departmentId: 'eng', employment: 'regular', position: 'member' }
}))
const room = {
  id: 'sample-room',
  name: '样件部总办群',
  members: crew.map(({ id }) => ({ botId: id })),
  replyMode: { kind: 'bot', botId: crew[0].id }
}

function Demo({ group = false }: { group?: boolean }) {
  const [createdAt] = useState(() => Date.now())
  const [revision, refresh] = useState(0)
  const [itemId, pick] = useState<string>()
  const [route, inspect] = useState('')
  const answer =
    '群里回帖：我用讲义副本试过目录核对。有扫描页的材料还要人工看。\n[样件](X:/example-folder/sample.pdf)'
  const rows = group
    ? ([
        {
          room: room.id,
          post: {
            sequence: 11,
            createdAt,
            groupId: room.id,
            text: '发现岗，今天能帮我们省哪一步？'
          },
          turn: {
            botId: crew[0].id,
            botName: crew[0].name,
            operationId: 'group-example',
            reply: answer,
            outcome: 'success'
          },
          answer
        }
      ] as unknown as SessionRow[])
    : []
  const store = {
    revision,
    refresh: () => refresh((n) => n + 1),
    bot: crew[0],
    items: discoveries(rows, new Set([crew[0].id])),
    loading: false,
    company: {
      people: crew,
      bots: crew,
      groups: [room],
      directory: { projects: [] },
      state: 'ready'
    },
    main: room,
    room,
    rows,
    deliveries: [],
    news: { data: { hasEarlier: false } },
    channel: {},
    problems: [],
    unresolved: []
  } as unknown as Workshop
  const noop = () => undefined
  return (
    <div className="yo-paper flex min-w-0 flex-col bg-background text-foreground">
      <WorkshopContent
        store={store}
        station="discovery"
        itemId={itemId}
        choose={(_station, id) => pick(id)}
        changePerson={noop}
        changeRoom={noop}
        go={noop}
        onPerson={inspect}
        onProject={inspect}
      />
      {route && <output>{route}</output>}
    </div>
  )
}

function stub(initial: 'unlinked' | 'ready' | 'missing') {
  return () => {
    let state = initial
    let version = 0
    const read: DiscoveryBridge = async (request) => {
      if (request.action === 'pick') {
        state = 'ready'
      } else if (request.action === 'forget') {
        state = 'unlinked'
      } else if (request.action === 'reveal') {
        throw new Error('演练不打开系统目录')
      }
      if (state !== 'ready') {
        return { status: state }
      }
      const day = dayOf(Date.now())
      return {
        status: 'ready',
        day,
        modified: Date.now(),
        version: String(++version),
        text: discoveryText(
          '文件夹原稿 · 目录比对法\n先用原文档的目录比一次。只对纯文字页有效，图片页另看。\n[演练参考](X:/example-folder/file.md)'
        )
      } satisfies DiscoveryResult
    }
    Object.assign(window.api, { yangDiscovery: read })
  }
}
const paint = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
async function click(frame: HTMLElement, label: string) {
  const button = Array.from(frame.querySelectorAll('button')).find(
    (item) => item.textContent === label
  )
  if (!button || button.disabled) {
    throw new Error('捡宝台没有对应入口')
  }
  button.click()
  await paint()
}
export const twoSources = defineFixture({
  width: 1030,
  setup: stub('ready'),
  render: () => <Demo group />,
  interact: async (frame) => {
    await paint()
    await click(frame, '读今日原稿')
    await click(frame, '读今天的回帖')
    const paper = frame.querySelector('[data-testid=yang-discovery-issue]')?.textContent
    const post = frame.querySelector('.yw-bench')?.textContent
    if (
      !paper?.includes('文件夹原稿') ||
      !post?.includes('群里回帖') ||
      post.includes('文件夹原稿') ||
      paper.includes('群里回帖') ||
      frame.textContent?.includes('example-folder')
    ) {
      throw new Error('两类来源不可混用或显示本机路径')
    }
  }
})
export const noPost = defineFixture({
  width: 830,
  setup: stub('ready'),
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    await click(frame, '读今日原稿')
    await click(frame, '刷新')
    if (
      !frame.textContent?.includes('当前页未见今天的回帖') ||
      !frame.textContent?.includes('文件夹原稿') ||
      frame.querySelector('.yw-shelf button')
    ) {
      throw new Error('文件不能充当回帖')
    }
  }
})
export const missingFile = defineFixture({
  width: 890,
  setup: stub('missing'),
  render: () => <Demo group />,
  interact: async (frame) => {
    await paint()
    if (
      !frame.textContent?.includes('今天的原稿还没放进来') ||
      !frame.textContent?.includes('群里回帖')
    ) {
      throw new Error('缺日报时仍应保留原回帖')
    }
  }
})
export const changeSource = defineFixture({
  width: 360,
  setup: stub('unlinked'),
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    await click(frame, '选日报文件夹')
    await click(frame, '读今日原稿')
    await click(frame, '取消关联')
    if (
      frame.textContent?.includes('文件夹原稿') ||
      !frame.textContent?.includes('还没选日报文件夹')
    ) {
      throw new Error('取消关联后仍展示文件')
    }
  }
})
