// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Growth } from './profile'
import { Gear } from './Gear'

let history: ReturnType<typeof record>[]
vi.mock('../workshop/use-workshop', () => ({
  useWorkshopItems: () => ({
    items: [
      { id: 'local', kind: '个人服务', server: 'ruler', title: '量尺', called: true, history }
    ],
    loading: false,
    problems: []
  })
}))
vi.mock('../workshop/preferences', () => ({ useWorkshopPins: () => [] }))
afterEach(cleanup)

const card: Growth = {
  id: 'maker',
  name: '甲',
  department: '工程',
  temporary: false,
  seated: true,
  role: '员工',
  avatar: 1,
  accessory: 'none',
  trait: '',
  reason: '',
  mood: '',
  aside: '',
  interests: [],
  rooms: [
    {
      id: 'topic',
      groupId: 'group',
      name: '校样',
      archived: false,
      lead: false,
      seated: true,
      released: false,
      files: []
    }
  ],
  partners: [],
  files: [],
  adopted: [],
  deliveriesKnown: true
}

function record(operationId: string, createdAt: number, status: string, adopted?: number) {
  return {
    room: 'topic',
    post: { createdAt },
    turn: { botId: card.id, operationId },
    files: adopted ? [{ person: card.id, adopted }] : [],
    calls: [{ server: 'ruler', status }]
  }
}

it.each(['失败', '中断', '执行中', '结果待核'])('shows %s after adoption', (status) => {
  history = [
    record('old', 1, '完成', 2),
    { ...record('wrong-topic', 6, '完成'), room: 'other' },
    { ...record('wrong-person', 5, '完成'), turn: { botId: 'other', operationId: 'other' } },
    record('current', 3, status)
  ]
  const open = vi.fn()
  const view = render(<Gear card={card} onProject={open} />)
  expect(view.getByText(/最近回合 current/)).toBeTruthy()
  expect(view.getByText(`调用${status}`)).toBeTruthy()
  expect(view.getByText('此前有采用件 · 回合 old')).toBeTruthy()
  expect(view.queryByText(/调用完成|同回合有采用件/)).toBeNull()
  fireEvent.click(view.getByText('看原群'))
  expect(open).toHaveBeenCalledWith('topic')
})
