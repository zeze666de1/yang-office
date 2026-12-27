import { useState } from 'react'
import { useAppStore } from '@/store'
import { makeAutomation } from '@/components/automations/automations-page-fixtures'
import { botAutomationFacts } from '../../../../../shared/bots/bot-automation-rows'
import { fixtureBot, fixtureCube, fixtureReport, fixtureRoom } from './workshop-fixtures'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { GroupPaper } from '../chat/GroupPaper'
import { stubBots } from '../../../component-fixtures/fixture-bots'
import { subscribeThroughCall } from '../../../component-fixtures/fixture-runtime-subscribe'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  discoveryText,
  type DiscoveryBridge,
  type DiscoveryResult
} from '../../../../../shared/yang-discovery'
import { dayOf, type RoomSource } from './history'
import { PaperNotice, type PaperNoticeProps } from './PaperNotice'
import News from '../cube/News'
import '../office.css'

let issue: DiscoveryResult
let reads = 0
let active: ((value: boolean) => void) | undefined
function source(version: string, days = 0): DiscoveryResult {
  const day = dayOf(Date.now() + days * 86_400_000)
  return {
    status: 'ready',
    version,
    day,
    modified: Date.parse(`${day}T10:30:00+08:00`),
    text: discoveryText(
      `文件原文 · ${version}\n给书签加页码，先用样稿比一次。\n[参考](X:/example-folder/file.md)\nhttps://example.org/${'长网址和中文样例'.repeat(18)}`
    )
  }
}

function setup(initial: string) {
  return () => {
    useAppStore.setState({ activeOrcaProfileId: 'local-fixture-paper' })
    issue = initial === 'unlinked' || initial === 'missing' ? { status: initial } : source(initial)
    reads = 0
    const load: DiscoveryBridge = async (request) => {
      if (request.action !== 'read') {
        throw new Error('只允许读取原稿')
      }
      reads++
      return issue
    }
    Object.assign(window.api, { yangDiscovery: load })
    Object.assign(window.api.ui, {
      isWindowActive: async () => true,
      onWindowActiveChanged: (cb: (value: boolean) => void) => {
        active = cb
      }
    })
  }
}

const paint = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
async function click(frame: HTMLElement, label: string) {
  const button = Array.from(frame.querySelectorAll('button')).find(
    (item) => item.textContent === label
  )
  if (!button || button.disabled) {
    throw new Error(`缺少入口 ${label}`)
  }
  button.click()
  await paint()
}
function check(frame: HTMLElement, value: string, expected = true) {
  if ((frame.textContent ?? '').includes(value) !== expected) {
    throw new Error(`原稿展示不符 · ${value}`)
  }
}

function Desk(props: Omit<PaperNoticeProps, 'onDiscovery'>) {
  const [route, setRoute] = useState('')
  return (
    <div className="yo-paper min-w-0 bg-background p-2 text-foreground">
      <PaperNotice {...props} onDiscovery={() => setRoute('已进入捡宝台')} />
      {route && <output hidden>{route}</output>}
    </div>
  )
}

const reply = '只属于原群的回文\n[演练](X:/report-source/file.md)'
const person = fixtureBot('demo-1', '样书员')
const head = fixtureRoom('demo', '总办群', [person])
const side = fixtureRoom('side', '排版组', [person])
function group(): RoomSource {
  const at = Date.parse(`${dayOf(Date.now())}T09:20:00+08:00`)
  const text = '发现岗，今天能帮我们省哪一步？'
  const { post } = fixtureReport(head, person, 'demo', 12, at, text, reply)
  return {
    group: head,
    messages: [
      {
        ...post,
        automationRun: {
          runId: 'sample-run',
          instructionsLength: text.length,
          trigger: 'scheduled',
          automation: {
            ...botAutomationFacts(makeAutomation({ name: '发现岗简报' })),
            bot: { botId: person.id }
          }
        }
      }
    ]
  }
}

function setupGroup(version: string) {
  return () => {
    stubBots([person], undefined, {
      results: {
        'bots.groups.list': { groups: [head, side] },
        'bots.groups.read': { group: head, messages: group().messages, hasEarlier: false }
      }
    })
    Reflect.set(window.api.runtime, 'subscribe', subscribeThroughCall)
    setup(version)()
  }
}
export const both = defineFixture({
  width: 640,
  setup: setupGroup('第一版'),
  render: () => <Desk transcript={group()} engineers={new Set(['demo-1'])} />,
  interact: async (frame) => {
    await paint()
    check(frame, '本群已有回帖')
    check(frame, '原帖 09:20')
    check(frame, '10:30 更新')
    check(frame, '只属于原群的回文', false)
    check(frame, '文件原文', false)
    check(frame, '给书签加页码，先用样稿比一次。', false)
    await click(frame, '读今日原稿')
    check(frame, '发现岗摘报', false)
    check(frame, '文件原文')
    check(frame, 'example-folder', false)
    if (frame.querySelector('a, img')) {
      throw new Error('原稿链接不应自动加载')
    }
    await click(frame, '去捡宝台')
    check(frame, '已进入捡宝台')
  }
})

export const folded = defineFixture({
  width: 320,
  setup: setup('旧版'),
  render: () => <Desk />,
  interact: async (frame) => {
    await paint()
    await click(frame, '收起这版')
    const before = reads
    active?.(false)
    active?.(true)
    await paint()
    if (reads !== before + 1) {
      throw new Error('窗口重新显示时应只读取一次')
    }
    check(frame, '收起这版', false)
    check(frame, '给书签加页码', false)
    issue = source('修订稿')
    active?.(false)
    active?.(true)
    await paint()
    await click(frame, '读今日原稿')
    check(frame, '修订稿')
    check(frame, '旧版', false)
    if (
      frame.scrollWidth > frame.clientWidth + 1 ||
      Array.from(frame.querySelectorAll('p')).some((p) => p.scrollWidth > p.clientWidth + 1)
    ) {
      throw new Error('长网址横向溢出')
    }
    await click(frame, '收起原稿')
    check(frame, '修订稿', false)
  }
})

export const stale = defineFixture({
  width: 310,
  setup: setup('昨日旧稿'),
  render: () => <Desk mode="news" reportAt={null} />,
  interact: async (frame) => {
    await paint()
    await click(frame, '读今日原稿')
    issue = source('过期回复', -1)
    await click(frame, '刷新')
    check(frame, '过期回复', false)
    check(frame, '昨日旧稿', false)
    check(frame, '当前页未见今天的回帖')
    issue = source('今日新稿')
    await click(frame, '刷新')

    check(frame, '今日新稿')
    check(frame, '本群已有回帖', false)
  }
})

export const noSource = defineFixture({
  width: 320,
  setup: setup('unlinked'),
  render: () => <Desk mode="news" reportAt={null} />,
  interact: async (frame) => {
    await paint()
    check(frame, '还没选日报文件夹')
    check(frame, '本群已有回帖', false)
    check(frame, '读今日原稿', false)
  }
})

export const missing = defineFixture({
  width: 340,
  setup: setup('missing'),
  render: () => (
    <div>
      <Desk transcript={group()} />
      <Desk mode="news" transcript={group()} engineers={new Set(['demo-1'])} />
    </div>
  ),
  interact: async (frame) => {
    await paint()
    if (frame.querySelectorAll('[data-testid="yang-paper-notice"]').length !== 1) {
      throw new Error('缺稿时群内不占位置')
    }
    check(frame, '本群已有回帖')
    check(frame, '今天的原稿还没放进来')
    check(frame, '读今日原稿', false)
  }
})

const noRooms: BotGroup[] = []
function Phone({ groups = noRooms }: { groups?: BotGroup[] }) {
  const [route, go] = useState('')
  const cube = fixtureCube(groups, go)

  return (
    <div className="yo-paper min-w-0 bg-background p-3 text-foreground">
      <News cube={cube} choose={go} topic="" setTopic={go} filter="report" />
      <output hidden>{route}</output>
    </div>
  )
}

export const phone = defineFixture({
  width: 340,
  setup: () => {
    stubBots([])
    Reflect.set(window.api.runtime, 'subscribe', subscribeThroughCall)
    setup('独立原稿')()
  },
  render: () => <Phone />,
  interact: async (frame) => {
    await paint()
    await click(frame, '读今日原稿')
    check(frame, '独立原稿')
    check(frame, '本群已有回帖', false)
    await click(frame, '去捡宝台')
    check(frame, 'discovery')
  }
})
export const rooms = defineFixture({
  width: 790,
  setup: setupGroup('本地新版'),
  render: () => (
    <div className="yo-paper grid grid-cols-2 gap-3 bg-background p-3 text-foreground">
      <div className="min-w-0">
        <GroupPaper group={head} messages={group().messages} />
        <GroupPaper group={side} messages={[]} />
      </div>
      <Phone groups={[head, side]} />
    </div>
  ),
  interact: async (frame) => {
    await paint()
    await paint()
    const cards = frame.querySelectorAll<HTMLElement>('[data-testid="yang-paper-notice"]')
    if (cards.length !== 2) {
      throw new Error('只应在总办群和简报页看到原稿')
    }
    await click(cards[0], '读今日原稿')
    check(cards[0], '本地新版')
    check(cards[0], '问样书员')
    check(cards[1], '回总办群')
    check(cards[0], '本群已有回帖')
    check(frame, 'report-source', false)
    check(cards[1], '本群已有回帖')
    check(cards[1], '本地新版', false)
    check(frame, '只属于原群的回文')
    await click(cards[0], '收起原稿')
    check(cards[1], '收起这版', false)
    await click(cards[0], '读今日原稿')
  }
})
