import { useState } from 'react'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { emptyDirectory, officeRoster } from '../../../../../shared/yang-company/directory'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { HistoryBridge, HistoryLine } from '../../../../../shared/yang-history'
import type { Company } from '../company/roster'
import { CurrentRows, recentLetters } from './Current'
import { Letters } from './Letters'
import HistoryPanel from './index'
import '../office.css'

const bots = [
  makeTestBot({ id: 'alice', name: '校对员小禾', chatSessionId: 'fixture-never-opened' }),
  makeTestBot({ id: 'bo', name: '顾问阿蓝' })
]
const directory = emptyDirectory()
const groups: Company['groups'] = [
  {
    id: 'test-group',
    name: '样书试读组',
    hostId: 'local',
    revision: 1,
    folder: 'crew',
    folderWorkspaceId: 'fw-crew',
    createdAt: 1,
    members: [{ botId: 'alice', sessionId: 'review' }],
    replyMode: { kind: 'all' }
  }
]
const office: Company = {
  people: officeRoster(directory, bots, groups),
  directory,
  problem: undefined,
  bots,
  state: 'ready',
  groupsLoaded: true,
  groups
}

const samples: HistoryLine[] = [
  '昨天试读的是哪个版本？',
  '第二版。校对表里有三个字需要改。',
  '把更正放进原话题。封面上的日期也一起核对。',
  '已经在原话题标了页码，下一版还要核对目录。',
  '目录还有什么问题？',
  '“附录”的页码和正文不一致，建议留一份对照稿。'
].map((text, index) => ({
  index,
  role: index % 2 ? 'assistant' : 'user',
  text,
  part: 0,
  parts: 1,
  at: Date.UTC(2025, 8, 1, 1, index * 2)
}))
const read: HistoryBridge = async ({ botId, query, window }) => {
  if (botId !== 'alice') {
    return { status: 'missing' }
  }
  const rows = samples.filter((r) => window?.kind === 'around' || !query || r.text.includes(query))
  return {
    status: 'ok',
    revision: 'fixture',
    botId,
    matches: rows.length,
    start: 0,
    rows,
    total: samples.length
  }
}

function Demo({ initial = 'alice' }: { initial?: string }) {
  const [personId, onPerson] = useState(initial)
  const [route, goto] = useState('')
  return (
    <div className="yo-paper flex h-[710px] min-w-0 flex-col">
      <HistoryPanel
        company={office}
        personId={personId}
        onPerson={onPerson}
        onChat={goto}
        onProject={goto}
      />
      {route && <output>{route}</output>}
    </div>
  )
}

const setup = () => {
  Object.assign(window.api, { yangHistory: read })
}
const paint = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
function click(frame: HTMLElement, text: string) {
  const target = Array.from(frame.querySelectorAll('button')).find(
    (button) => button.textContent === text
  )
  if (!target || target.disabled) {
    throw new Error(`演练找不到${text}`)
  }
  target.click()
}
export const desktop = defineFixture({
  setup,
  width: 1060,
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    const message: NativeChatMessage = {
      id: 'one',
      source: 'transcript',
      role: 'assistant',
      timestamp: 0,
      blocks: [{ type: 'text', text: '可读' }]
    }
    const visible = recentLetters([
      message,
      { ...message, agentId: 'worker' },
      { ...message, role: 'reasoning' },
      {
        ...message,
        blocks: [
          { type: 'text', text: '内部', botContext: { botId: 'alice', changed: ['memory'] } }
        ]
      },
      {
        ...message,
        role: 'user',
        automationRun: {
          runId: 'past-run',
          trigger: 'scheduled',
          instructionsLength: 2,
          automation: {
            id: 'sample',
            name: '样刊',
            enabled: false,
            nextRunAt: 86_400_001,
            updatedAt: 1,
            dtstart: 1,
            rrule: 'FREQ=DAILY',
            workspaceId: 'fw-crew'
          }
        }
      }
    ])
    if (
      visible.length !== 1 ||
      visible[0].text !== '可读' ||
      frame.querySelectorAll('article').length !== samples.length
    ) {
      throw new Error('旧信与当前可见文本范围不符。')
    }
  }
})
export const around = defineFixture({
  setup,
  width: 970,
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    const input = frame.querySelector('input[type=search]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '原话题')
    input?.dispatchEvent(new Event('input', { bubbles: true }))
    await paint()
    click(frame, '查找')
    await paint()
    if (frame.querySelectorAll('mark').length !== 2) {
      throw new Error('没有标出两个查找结果。')
    }
    click(frame, '看前后')
    await paint()
    if (
      frame.querySelectorAll('article').length !== samples.length ||
      !frame.querySelector('article[aria-current=true]')?.textContent?.includes('第 3 条')
    ) {
      throw new Error('没有回到原话上下文。')
    }
    click(frame, '回到查找结果')
    await paint()
    if (frame.querySelectorAll('article').length !== 2) {
      throw new Error('没有还原查找结果。')
    }
    click(frame, '看前后')
    await paint()
  }
})
export const compare = defineFixture({
  width: 960,
  render: () => (
    <div className="yo-paper flex h-[590px]">
      <div className="yh-archive">
        <div className="yh-desk">
          <Letters botId="alice" name="校对员小禾" read={read} />
          <div className="ga-panel yh-note">
            <h3>现在 · 本人私聊</h3>
            <CurrentRows
              name="校对员小禾"
              rows={[
                {
                  id: 'u',
                  role: 'user',
                  at: Date.UTC(2025, 8, 4, 3, 12),
                  text: '再帮我核一下新版的目录。'
                },
                {
                  id: 'a',
                  role: 'assistant',
                  at: Date.UTC(2025, 8, 4, 3, 15),
                  text: '这份目录里，附录和正文都写的是第 83 页。'
                }
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  ),
  interact: async (frame) => {
    await paint()
    if (
      frame.querySelector('.yh-recent')?.textContent?.includes('第二版') ||
      frame.querySelector('.yh-letters')?.textContent?.includes('83 页')
    ) {
      throw new Error('新旧会话混在一起。')
    }
  }
})
export const routes = defineFixture({
  setup,
  width: 930,
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    click(frame, '回本人原会话')
    await paint()
    if (frame.querySelector('output')?.textContent !== 'alice') {
      throw new Error('原会话跳转对象有误。')
    }
    click(frame, '回原群')
    await paint()
    if (frame.querySelector('output')?.textContent !== 'test-group') {
      throw new Error('群入口没有指向对应的群。')
    }
  }
})
export const small = defineFixture({
  setup,
  width: 360,
  render: () => <Demo />,
  interact: async (frame) => {
    await paint()
    const surface = frame.querySelector('.yh-archive')
    if (!surface || surface.scrollWidth > surface.clientWidth + 1) {
      throw new Error('窄窗出现横向溢出。')
    }
  }
})
export const missing = defineFixture({
  setup,
  width: 790,
  render: () => <Demo initial="bo" />,
  interact: async (frame) => {
    await paint()
    if (frame.querySelector('article') || frame.textContent?.includes('原话题')) {
      throw new Error('其他人的旧信不该出现。')
    }
    click(frame, '找本人聊聊')
    await paint()
    if (frame.querySelector('output')?.textContent !== 'bo') {
      throw new Error('单聊路由没有指向本人。')
    }
  }
})
export const attachments = defineFixture({
  width: 490,
  render: () => {
    const retrieve: HistoryBridge = async ({ botId, revision, window }) => {
      const file = { slot: 2, name: '样书校对表 · 复核版.csv', state: 'current' } as const
      if (window?.kind === 'reveal') {
        if (botId !== 'alice' || revision !== 'fixture' || window.at !== 5 || window.slot !== 2) {
          return { status: 'unavailable' }
        }
        return {
          status: 'file',
          botId,
          file: {
            ...file,
            state: 'changed',
            ...(window.intent === 'existing' ? { revealed: true as const } : {})
          }
        }
      }
      return {
        status: 'ok',
        botId,
        revision: 'fixture',
        start: 0,
        total: 6,
        matches: 6,
        rows: samples.map<HistoryLine>((line) =>
          line.index !== 5
            ? line
            : {
                ...line,
                files: [
                  file,
                  { slot: 4, name: '检查清单.cmd', state: 'current' },
                  { slot: 7, name: '第一版样书.pdf', state: 'missing' },
                  { slot: 8, name: '目录.xlsx', state: 'outside' }
                ]
              }
        )
      }
    }
    return (
      <div className="yo-paper flex h-[695px]">
        <div className="yh-archive">
          <Letters botId="alice" name="校对员小禾" read={retrieve} />
        </div>
      </div>
    )
  },
  interact: async (frame) => {
    await paint()
    const files = frame.querySelector('[aria-label="本条回复的附件"]')
    if (
      !files ||
      files.querySelectorAll('button').length !== 2 ||
      !files.textContent?.includes('只定位，不运行')
    ) {
      throw new Error('只有可定位附件才应提供按钮。')
    }
    click(frame, '在文件夹中显示')
    await paint()
    if (!files.textContent?.includes('文件内容已变') || files.textContent.includes('已请求定位')) {
      throw new Error('原件变化时应先提示，不能自动定位现存文件。')
    }
    click(frame, '定位现存文件')
    await paint()
    if (!files.textContent?.includes('已请求定位现存文件')) {
      throw new Error('没有标明此次定位的是现存文件。')
    }
  }
})
