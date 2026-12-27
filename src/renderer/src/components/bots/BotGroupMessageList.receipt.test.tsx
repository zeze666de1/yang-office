// @vitest-environment happy-dom
import { createRef, type ComponentProps } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createProgrammaticScrollMarks } from '@/lib/list-interaction/virtualized-scrolling/programmatic-scroll-marks'
import type * as NativeChatViewMemory from '../native-chat/pane/ownership/native-chat-view-memory'
import { BotGroupMessageList } from './BotGroupMessageList'
import { BotGroupTranscriptRows } from './bot-group-transcript-rows'

const list = vi.hoisted(() => {
  const viewport: { scrollElement: HTMLDivElement | null } = { scrollElement: null }
  return {
    ...viewport,
    getOffsetForIndex: vi.fn(() => [125, 'start']),
    getVirtualItemForOffset: vi.fn(),
    scrollOffset: 0
  }
})

// Keep the real list and its restore effect. Delay the virtualizer's scrollElement
// by one commit, like a room returning from a different page.
vi.mock('@/lib/list-interaction/use-windowed-command-virtualizer', () => ({
  useWindowedVirtualizer: () => ({ virtualizer: list, virtualItems: [], totalSize: 1200 })
}))
vi.mock('../native-chat/viewport/virtualization/use-native-chat-scroll-margin', () => ({
  useNativeChatScrollMargin: () => ({ scrollMargin: 0, sizerRef: null })
}))
vi.mock('../native-chat/pane/ownership/native-chat-view-memory', async (original) => ({
  ...(await original<typeof NativeChatViewMemory>()),
  useNativeChatViewMemory: () => ({
    saved: { atEnd: false, messageId: 'previous', offsetInRow: 7 },
    write: vi.fn()
  })
}))

function setup(revealIndex?: number) {
  const pane = document.createElement('div')
  Object.defineProperty(pane, 'scrollTop', { value: 0, writable: true })
  const props: ComponentProps<typeof BotGroupMessageList> = {
    messages: ['previous', 'production'].map((id, i) => ({
      id,
      groupId: 'g',
      sequence: 13 + i,
      text: id,
      author: { kind: 'owner' as const },
      turns: [],
      createdAt: i
    })),
    hostId: 'local',
    groupId: 'g',
    threadId: undefined,
    tabId: 'group-tab',
    isVisible: true,
    findActive: false,
    scrollRef: { current: pane },
    programmaticScrollMarks: createProgrammaticScrollMarks(),
    readerAtEnd: () => false,
    leaveEnd: vi.fn(),
    ownerRows: new Map(),
    roomContext: null,
    fileContexts: new Map(),
    roomLinks: { onLinkClick: undefined, request: vi.fn(), rootRef: createRef() },
    roomRows: new BotGroupTranscriptRows(),
    sessions: new Map(),
    onReply: vi.fn(),
    scrollMessageToTop: vi.fn()
  }
  const view = render(<BotGroupMessageList {...props} revealIndex={revealIndex} />)
  return {
    pane,
    attach: () => {
      list.scrollElement = pane
      view.rerender(<BotGroupMessageList {...props} messages={[...props.messages]} />)
    }
  }
}

afterEach(() => {
  cleanup()
  list.scrollElement = null
  vi.clearAllMocks()
})

it('keeps an explicit receipt landing when the target pin clears before attachment', () => {
  const { pane, attach } = setup(1)
  pane.scrollTop = 875
  attach()
  expect(list.getOffsetForIndex).not.toHaveBeenCalled()
  expect(pane.scrollTop).toBe(875)
})

it('still restores the ordinary reading anchor and offset on a normal room visit', () => {
  const { pane, attach } = setup()
  attach()
  expect(list.getOffsetForIndex).toHaveBeenCalledWith(0, 'start')
  expect(pane.scrollTop).toBe(132)
})
