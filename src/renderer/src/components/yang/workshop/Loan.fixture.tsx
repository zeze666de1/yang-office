import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { stubBots } from '../../../component-fixtures/fixture-bots'
import { subscribeThroughCall } from '../../../component-fixtures/fixture-runtime-subscribe'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { Delivery, DeliveryBridge } from '../../../../../shared/yang-deliveries'
import { currentDirectory } from '../company/directory-store'
import { WorkshopContent } from './index'
import type { Workshop, WorkshopItem } from './use-workshop'
import { useWorkshopChoices } from './preferences'
import { activePin, retainedPicture } from './facility'
import portrait from '../../../../../../resources/yang/scene/desk.png'
import backdrop from '../../../../../../resources/yang/scene/studio.png'
import '../office.css'

const people = ['样书员', '试印员', '总经理'].map((name, i) => ({
  id: `loan-person-${i}`,
  name,
  hostId: 'local',
  folder: `demo-${i}`,
  folderWorkspaceId: `workspace-${i}`,
  agent: 'codex',
  paused: false,
  seated: true,
  department: i === 2 ? name : '试制组',
  profile: { departmentId: 'production', position: 'member', employment: 'regular' }
}))
const from: BotGroup = {
  id: 'source-demo',
  hostId: 'local',
  name: '样书校对',
  revision: 1,
  folder: 'source',
  folderWorkspaceId: 'source-workspace',
  createdAt: 1,
  members: people.map((p) => ({ botId: p.id, sessionId: `source-${p.id}` })),
  replyMode: { kind: 'mentions' }
}
const receiving: BotGroup = {
  ...from,
  id: 'target-demo',
  name: '试印项目',
  folder: 'target',
  folderWorkspaceId: 'target-workspace',
  members: [from.members[1]],
  threads: [
    { id: 'target-topic', title: '背面试印', createdAt: 2, members: [from.members[1]] },
    { id: 'wrong-topic', title: '排版组内部', createdAt: 2, members: [] }
  ]
}
const groups = [from, receiving]
const pictures: Delivery[] = ['核对台.png', '试印台.png'].map((filename, i) => ({
  id: `demo-drawing-${i}`,
  author: people[0].name,
  person: people[0].id,
  room: from.id,
  operation: 'source-operation',
  original: '合成私有原件',
  filename,
  adopted: 1,
  bytes: 100,
  recorded: 2
}))
const tool = {
  id: 'skill:fixture-loan',
  kind: '技能',
  station: 'gear',
  title: '页码校核',
  source: '样书校对',
  detail: '本地样例',
  candidates: people.map((p) => p.id),
  adopted: true,
  history: [
    {
      room: from.id,
      post: { groupId: from.id, sequence: 7, createdAt: 1 },
      trial: true,
      calls: [],
      files: pictures,
      turn: {
        botId: people[0].id,
        botName: people[0].name,
        operationId: 'source-operation',
        outcome: 'success'
      },
      answer: '合成私有原文'
    }
  ]
} as unknown as WorkshopItem
const original = (id: string) => readNativeChatComposerDraft(BOT_GROUP_DRAFT_SCOPE_PREFIX + id).text
function Example() {
  const [target, visit] = useState('')
  const [withdrawn, withdraw] = useState(false)
  const [changed, change] = useState(false)
  const [failed, fail] = useState(false)
  const [retired, retire] = useState(false)
  const [selection, setSelection] = useState(tool.id)
  const sample = failed
    ? {
        ...tool,
        history: tool.history?.map((r) => ({
          ...r,
          turn: { ...r.turn, outcome: 'failure' as const }
        }))
      }
    : tool
  const current = retired ? { ...sample, retired: true, unavailable: true } : sample
  const deliveries = pictures.map((p, i) =>
    (i === 0 ? withdrawn : changed) ? { ...p, adopted: null } : p
  )
  const store = {
    bot: people[0],
    company: { people, bots: people, groups, directory: currentDirectory(), state: 'ready' },
    items: [current],
    room: from,
    main: from,
    news: {},
    channel: {},
    rows: [],
    deliveries,
    problems: [],
    unresolved: [],
    refresh: () => undefined
  } as unknown as Workshop
  const setting = useWorkshopChoices(people[0].id)
  const pinned = activePin(setting, [current], people[0].id)
  const symbol = retainedPicture(pinned?.pin, deliveries)
  const noop = () => undefined
  return (
    <div className="yo-paper min-w-0 bg-background p-2 text-foreground">
      <div className="flex flex-wrap gap-2 text-xs">
        <button onClick={() => withdraw(!withdrawn)}>切换图一采用</button>
        <button onClick={() => change(!changed)}>切换图二采用</button>
        <button onClick={() => fail(!failed)}>切换失败回执</button>
        <button onClick={() => retire(!retired)}>切换目录失效</button>
      </div>
      <output data-testid="loan-pin">
        {pinned
          ? [pinned.tool.title, pinned.pin.open, symbol?.filename || '通用图标'].join(' · ')
          : '未摆放'}
      </output>
      <WorkshopContent
        store={store}
        station="gear"
        itemId={selection}
        choose={(_, value) => setSelection(value ?? tool.id)}
        changePerson={noop}
        changeRoom={noop}
        onProject={visit}
        onPerson={noop}
      />
      <output data-testid="loan-draft" className="whitespace-pre-wrap text-xs">
        {target && original(target)}
      </output>
      <output data-testid="loan-room">{target}</output>
      <output data-testid="loan-other" hidden>
        {original(from.id) + original(receiving.id)}
      </output>
    </div>
  )
}
export const crossRoom = defineFixture({
  width: 930,
  setup: () => {
    stubBots(people as unknown as Bot[], undefined, {
      results: { 'bots.groups.list': { groups } },
      record: ({ method }) => {
        if (
          !['bots.groups.list', 'bots.list', 'bots.upNext.unseen', 'bots.chatTree'].includes(method)
        ) {
          throw new Error('只允许读取演练名册')
        }
      }
    })
    Reflect.set(window.api.runtime, 'subscribe', subscribeThroughCall)
    const preview: DeliveryBridge = async (request) => {
      if (request.action !== 'preview') {
        throw new Error('只允许预览演练图')
      }
      const i = pictures.findIndex((p) => p.id === request.id)
      return i === -1 ? [] : [{ ...pictures[i], preview: i === 0 ? portrait : backdrop }]
    }
    Object.assign(window.api, { yangDeliveries: preview })
  },
  render: () => <Example />
})
