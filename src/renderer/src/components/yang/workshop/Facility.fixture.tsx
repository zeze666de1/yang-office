import { useLayoutEffect, useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import pictureUrl from '../../../../../../resources/yang/scene/desk.png'
import type { Delivery, DeliveryBridge } from '../../../../../shared/yang-deliveries'
import { usePicture } from '../building/use-picture'
import PlayRoom from '../play'
import { Workpiece } from './Workpiece'
import { Workpad } from './Workpad'
import type { Workshop, WorkshopItem } from './use-workshop'
import { activePin, retainedPicture, roomTool } from './facility'
import type { Setting } from './preferences'
import '../office.css'

const sample: Delivery = {
  id: 'demo-retained',
  filename: '样件台演练图.png',
  room: 'lab',
  operation: 'proof',
  person: 'designer',
  author: '设计演练员',
  original: 'fixture',
  bytes: 100,
  recorded: 1782888888000,
  adopted: 1782888899000
}
const tool: WorkshopItem = {
  id: 'fixture:probe',
  title: '样件校核',
  station: 'gear',
  kind: '技能',
  source: '演练组',
  detail: '样例',
  adopted: false,
  candidates: ['maker']
}
const pin: Setting = {
  id: tool.id,
  title: tool.title,
  station: tool.station,
  mode: 'pin',
  open: 'try',
  personId: 'maker',
  picture: { id: sample.id, adopted: true },
  projectId: 'lab'
}
const actor = { id: 'maker', name: '演练员', department: '试制组', seated: true }
const store = {
  bot: actor,
  room: {
    id: 'lab',
    name: '隔离试制组',
    members: [{ botId: actor.id }],
    replyMode: { kind: 'bot', botId: actor.id }
  },
  deliveries: [sample],
  company: { people: [actor], bots: [actor], directory: { projects: [] }, state: 'ready' }
} as unknown as Workshop

function RoomExample() {
  useLayoutEffect(() => {
    const original = window.api.yangDeliveries
    const preview: DeliveryBridge = async (request) => {
      if (request.action !== 'preview' || request.id !== sample.id) {
        throw new Error('隔离演练只读取本张图片')
      }
      return [{ ...sample, preview: pictureUrl }]
    }
    Object.assign(window.api, { yangDeliveries: preview })
    return () => {
      Object.assign(window.api, { yangDeliveries: original })
    }
  }, [])
  const [opened, show] = useState(false)
  const picture = usePicture(retainedPicture(pin, [sample]))
  const bound = activePin([pin], [tool], pin.personId)
  if (!bound) {
    throw new Error('演练装配没有匹配工具。')
  }
  const object = roomTool(bound, 'lab', picture?.url)
  const noop = () => undefined
  return (
    <div className="yo-paper bg-background text-foreground">
      <div className="h-[460px]">
        <PlayRoom
          roomKey="production"
          roomId="workshop-fixture"
          people={[]}
          quiet
          items={[object.item]}
          onAction={(id) =>
            show(
              id === object.item.id &&
                object.target.itemId === tool.id &&
                object.target.personId === pin.personId &&
                object.target.projectId === 'lab'
            )
          }
          onPerson={noop}
          onBubble={noop}
          onExit={noop}
        />
      </div>
      {opened && (
        <div className="p-3">
          <h3 className="mb-2 text-sm font-semibold">{tool.title}</h3>
          <Workpiece personId={pin.personId} item={tool} store={store} setting={pin} />
          <Workpad store={store} item={tool} initial={pin.open} onPerson={noop} onProject={noop} />
        </div>
      )}
    </div>
  )
}

export const placed = defineFixture({
  width: 690,
  render: () => <RoomExample />,
  interact: async (frame) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    const spot = frame.querySelector<HTMLButtonElement>('[data-item="tool"]')
    if (!spot?.querySelector('img')) {
      throw new Error('留版图未出现在原房间物件上。')
    }
    spot.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const swap = Array.from(frame.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('换工位外观')
    )
    if (!swap) {
      throw new Error('点击物件没有回到对应工作台。')
    }
    const editor = frame.querySelector('textarea')
    const groupDraft = Array.from(frame.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('填进群草稿')
    )
    if (!editor || editor.value || !groupDraft?.disabled) {
      throw new Error('再试入口应展开一个空样件框，没有材料时不应生成草稿。')
    }
    swap.click()
    await new Promise((resolve) => setTimeout(resolve, 150))
    const image = frame.querySelector<HTMLImageElement>('img[alt="样件台演练图.png"]')
    if (!image || !image.naturalWidth) {
      throw new Error('交付柜预览未正确显示。')
    }
  }
})
