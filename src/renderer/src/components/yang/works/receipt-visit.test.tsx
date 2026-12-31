// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BotGroupMessageSchema, BotGroupSchema } from '../../../../../shared/bots/bot-group-schema'
import { emptyDirectory } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { Works } from '../growth/Journal'
import { Replies } from '../growth/LessonReceipts'
import { lessonTag } from '../growth/lesson'
import type { Growth } from '../growth/profile'
import type { WorkOrder } from './model'
import { receiptIndex } from './receipt-origin'
import { openReceiptRoom, useReceiptVisit, visitReceipt } from './receipt-visit'
import { WorkHistory } from './WorkHistory'

const { info, check } = vi.hoisted(() => ({ info: vi.fn(), check: vi.fn() }))
vi.mock('sonner', () => ({ toast: { info } }))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ activeOrcaProfileId: profile }) } }))
vi.mock('@/store/use-app-store-keys', () => ({ useAppStoreKey: () => profile }))
vi.mock('@/lib/bot-group-catalog-snapshot', () => ({ readBotGroupsOnHost: () => [room, other] }))
vi.mock('../company/directory-store', () => ({ verifiedDirectory: () => emptyDirectory() }))
vi.mock('./orders', () => ({ requireCurrent: check }))
vi.mock('@/components/ui/button', () => ({ Button: 'button' }))
vi.mock('@/i18n/use-translate', () => ({ useIntlLocale: () => 'zh-CN' }))
vi.mock('../illustration', () => ({ GameArt: () => null }))
vi.mock('../life/preferences', () => ({}))
vi.mock('../art/ArtProof', () => ({ ArtProof: () => null }))
vi.mock('../growth/CrewEvidencePanel', () => ({ CrewEvidencePanel: () => null }))
vi.mock('../growth/Teaching', () => ({}))
vi.mock('../DeliveryUse', () => ({}))
vi.mock('../chat/room-receipts', () => ({ receiptLabel: () => '', deliveryLinks: () => [] }))
vi.mock('../chat/inbox-store', () => ({ useOfficeInbox: () => ({ deliveries: [first, second] }) }))
vi.mock('@/components/bots/use-bot-group-transcript', () => ({
  useBotGroupTranscript: (g: typeof room) => ({
    data: { group: g, messages: posts.filter((m) => m.groupId === g.id) }
  })
}))
vi.mock('../assets', () => ({ assetTargetFor: () => undefined, useOfficeAssets: () => undefined }))
vi.mock('../company/elements', () => ({ hint: 'hint', row: 'row' }))
vi.mock('../space', () => ({ useSpace: () => ({ rooms: [] }) }))
vi.mock('./store', () => ({ installationAt: () => undefined }))
vi.mock('./site', () => ({ findPiece: () => undefined }))
vi.mock('./seating', () => ({}))
vi.mock('./tool-link', () => ({}))
vi.mock('./WorkParts', () => ({}))

let profile = 'local'
const open = vi.fn()
function project(id: string) {
  return BotGroupSchema.parse({
    id,
    name: id,
    hostId: 'local',
    revision: 1,
    folder: id,
    folderWorkspaceId: id,
    createdAt: 1,
    replyMode: { kind: 'mentions' },
    members: ['ops', 'qa'].map((botId) => ({ botId, sessionId: `${id}${botId}` }))
  })
}
const room = project('morning'),
  other = project('evening')
const first: Delivery = {
  id: 'version-a',
  filename: 'shift.md',
  room: room.id,
  operation: 'op4',
  person: 'ops',
  author: '同事',
  original: 'shift.md',
  bytes: 1,
  recorded: 4,
  adopted: null
}
const second: Delivery = { ...first, id: 'version-b', person: 'qa', operation: 'op5' }
function seat(g: typeof room, personId: string) {
  return { group: g, roomId: g.id, personId, name: '同事', archived: false }
}
function message(sequence: number, botId: string, g = room) {
  return BotGroupMessageSchema.parse({
    id: `p${sequence}`,
    groupId: g.id,
    sequence,
    author: { kind: 'owner' },
    createdAt: 1,
    text: sequence === 6 || sequence === 7 ? lessonTag(first, seat(g, botId)) : '交接',
    turns: [
      {
        botId,
        botName: '同事',
        operationId: `op${sequence}`,
        sessionId: `${g.id}${botId}`,
        agent: 'codex',
        avatar: null,
        outcome: 'success',
        reply: '已回复'
      }
    ]
  })
}
const posts = [
  message(4, 'ops'),
  message(5, 'qa'),
  message(6, 'ops'),
  message(7, 'qa', other),
  message(19, 'ops')
]
const owners = new Map(posts.map((post) => [post.id, { post }]))
const key = {
  groupId: room.id,
  id: 'p19',
  sequence: 19,
  botId: 'ops',
  sessionId: 'morningops',
  operationId: 'op19'
}
const order: WorkOrder = {
  id: 'repair',
  intent: 'repair',
  revision: 2,
  status: 'draft',
  target: { kind: 'software', id: 'app', label: '记录' },
  description: '回到交办',
  scope: 'part',
  attachments: [],
  receipts: [],
  createdAt: 1,
  updatedAt: 2,
  history: [
    {
      description: '检查',
      revision: 1,
      status: 'restored',
      scope: 'part',
      attachments: [],
      receipts: [],
      updatedAt: 1,
      posted: { ...key, postId: key.id }
    }
  ]
}
function history(groups = [room]) {
  const company = {
    people: [],
    bots: [],
    directory: emptyDirectory(),
    groups,
    groupsLoaded: true,
    state: 'ready' as const,
    problem: undefined
  }
  const view = render(
    <WorkHistory
      order={order}
      company={company}
      unavailable={false}
      openRoom={open}
      run={vi.fn()}
    />
  )
  fireEvent.click(view.getByText('原群第 19 条'))
}
function badge(file: Delivery) {
  const card: Growth = {
    id: file.person,
    name: file.author,
    department: '部门',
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
    partners: [],
    rooms: [
      {
        id: room.id,
        groupId: room.id,
        name: room.name,
        archived: false,
        lead: false,
        seated: true,
        released: false,
        files: []
      }
    ],
    files: [{ ...file, craft: '文稿' }],
    adopted: [],
    deliveriesKnown: true
  }
  const view = render(<Works card={card} initialAll onProject={open} onPerson={vi.fn()} />)
  fireEvent.click(view.getByText(room.name))
}
beforeEach(() => {
  vi.useFakeTimers()
  profile = 'local'
})
afterEach(() => {
  act(() => {
    window.dispatchEvent(new Event('pointerdown'))
  })
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it.each([4, 5, 6, 7, 19])('resolves the clicked origin for post %i without an extra read', (n) => {
  const post = posts.find((p) => p.sequence === n)
  if (!post) {
    throw new Error('fixture')
  }
  const group = n === 7 ? other : room
  const turn = post.turns[0]
  const view = renderHook(() => useReceiptVisit(owners))
  if (n === 19) {
    history()
  } else if (n < 6) {
    badge(n === 4 ? first : second)
  } else {
    const panel = render(<Replies row={first} seat={seat(group, turn.botId)} onProject={open} />)
    fireEvent.click(panel.getByText('回话题'))
  }
  expect(open.mock.calls).toEqual([[group.id]])
  const visit = view.result.current
  if (!visit) {
    throw new Error('missing visit')
  }
  expect(visit.key).toMatchObject({
    id: post.id,
    operationId: turn.operationId,
    botId: turn.botId,
    sessionId: turn.sessionId
  })
  expect(visit.valid()).toBe(true)
  expect(receiptIndex([post], visit.key)).toBe(0)
  expect(receiptIndex([{ ...post, turns: [{ ...turn, revoked: true }] }], visit.key)).toBe(-1)
  if (n === 19) {
    expect(check).toHaveBeenCalledWith(order)
  } else {
    expect(check).not.toHaveBeenCalled()
  }
})

it.each(['wheel', 'keydown', 'pointerdown'])(
  'cancels both paths on %s without a later hint',
  (event) => {
    const view = renderHook(() => useReceiptVisit(owners))
    badge(first)
    act(() => {
      window.dispatchEvent(new Event(event))
    })
    expect(view.result.current).toBeUndefined()
    history()
    act(() => {
      window.dispatchEvent(new Event(event))
      vi.advanceTimersByTime(6100)
    })
    expect(view.result.current).toBeUndefined()
    expect(info).not.toHaveBeenCalled()
  }
)
it('replaces either source without leaving a stale timer or deduplication state', () => {
  const view = renderHook(() => useReceiptVisit(owners))
  badge(first)
  const saved = view.result.current
  expect(saved?.preview('one')).toBe(true)
  expect(saved?.preview('one')).toBe(false)
  history()
  const repair = view.result.current
  expect(saved?.valid()).toBe(false)
  saved?.cancel()
  expect(repair?.valid()).toBe(true)
  expect(repair?.preview('one')).toBe(true)
  act(() => {
    openReceiptRoom(profile, room.id, open, second)
  })
  expect(repair?.valid()).toBe(false)
  expect(view.result.current?.key.id).toBe('p5')
  expect(vi.getTimerCount()).toBe(1)
  act(() => {
    vi.advanceTimersByTime(6000)
  })
  expect(info).toHaveBeenCalledTimes(1)
  expect(info).toHaveBeenCalledWith(expect.stringContaining('原群查看历史消息'))
})
it('keeps the room but cannot select an absent post', () => {
  const view = renderHook(() => useReceiptVisit(new Map()))
  badge(first)
  expect(view.result.current).toBeUndefined()
  expect(open).toHaveBeenCalledWith(room.id)
  act(() => {
    vi.advanceTimersByTime(6000)
  })
  expect(info).toHaveBeenCalledWith(expect.stringContaining('未定位到原帖'))
})
it('rejects the same display name on another seat and a switched company', () => {
  const post = message(4, 'qa')
  const wrong = new Map([[post.id, { post }]])
  const view = renderHook(() => useReceiptVisit(wrong))
  badge(first)
  expect(view.result.current).toBeUndefined()
  profile = 'other'
  act(() => {
    openReceiptRoom('local', room.id, open, second)
  })
  expect(open).toHaveBeenCalledTimes(1)
  expect(info).toHaveBeenCalledWith(expect.stringContaining('公司已变化'))
})
it('checks the current order before returning and distinguishes saved text from a bare root', () => {
  check.mockImplementationOnce(() => {
    throw new Error('new revision')
  })
  history()
  expect(open).not.toHaveBeenCalled()
  expect(info).toHaveBeenCalledWith(expect.stringContaining('原单已变化'))
  for (const text of [null, '原文']) {
    act(() => {
      visitReceipt(order, { companyId: profile, key, title: '交办', text }, open)
      vi.advanceTimersByTime(6000)
    })
    expect(info).toHaveBeenLastCalledWith(
      text
        ? '当前未定位到原群第 19 帖，请回工务看完整原文。'
        : '当前未定位到原群第 19 帖，请在原群查看历史消息。'
    )
  }
})

it('falls back to the same room with a hint when the historical seat is gone', () => {
  const view = renderHook(() => useReceiptVisit(owners))
  badge(second)
  history([{ ...room, members: room.members.filter((member) => member.botId !== key.botId) }])
  expect(open.mock.calls).toEqual([[room.id], [room.id]])
  expect(view.result.current).toBeUndefined()
  act(() => {
    vi.advanceTimersByTime(6000)
  })
  expect(info).toHaveBeenCalledTimes(1)
  expect(info).toHaveBeenCalledWith(expect.stringContaining('原群查看历史消息'))
})
