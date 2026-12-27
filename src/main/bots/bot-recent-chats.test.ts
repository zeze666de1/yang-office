import { describe, expect, it, vi } from 'vitest'

vi.mock('../runtime/rpc/methods/bots-chats', () => ({ readBotChats: vi.fn() }))
vi.mock('./bot-chat-tree-host', () => ({ readSharedBotChatTree: vi.fn() }))

import type { BotGroup } from '../../shared/bots/bot-group'
import {
  botRecentChatsSection,
  type BotRecentChat,
  visibleBotRecentChats
} from './bot-recent-chats'

const now = 1_000_000_000
const chat = (lastSaid: string | null): BotRecentChat => ({
  id: 'chat-1',
  title: 'Triage',
  lastActivityAt: now,
  lastSaid,
  workers: [],
  self: false
})

describe('botRecentChatsSection', () => {
  it('limits a project to the same employee’s live seats before ranking recent chats', () => {
    const root = 'bot-group-member-project'
    const thread = 'bot-group-member-topic'
    const former = 'bot-group-member-former'
    const colleague = 'bot-group-member-colleague'
    const group: BotGroup = {
      id: 'project',
      name: 'Project',
      hostId: 'local',
      folder: '/work/project',
      folderWorkspaceId: 'folder:project',
      revision: 1,
      createdAt: 0,
      replyMode: { kind: 'all' },
      members: [
        { botId: 'a', sessionId: root },
        { botId: 'b', sessionId: colleague }
      ],
      formerSessionIds: [former],
      threads: [{ id: 'topic', createdAt: 0, members: [{ botId: 'a', sessionId: thread }] }]
    }
    const scope = { root, groups: [group], botId: 'a' }
    const rows = [
      ...Array.from({ length: 10 }, (_, n) => ({
        ...chat('private reply'),
        id: `other-${n}`,
        title: '/other/file.txt'
      })),
      { ...chat('former reply'), id: former },
      { ...chat('colleague reply'), id: colleague },
      { ...chat('same project'), id: thread, lastActivityAt: now - 1 }
    ]
    expect(visibleBotRecentChats(rows, now, scope)).toEqual([rows.at(-1)])
    expect(visibleBotRecentChats(rows, now, { ...scope, root: former })).toEqual([])
    expect(visibleBotRecentChats(rows, now, { ...scope, root: 'unknown' })).toEqual([])
    expect(visibleBotRecentChats(rows, now, { ...scope, botId: 'b' })).toEqual([])
    expect(visibleBotRecentChats(rows, now)).toEqual(rows.slice(0, 10))
  })

  it('quotes dollar signs reversibly in every Codex reference field', () => {
    const recent = {
      ...chat('지난 대화의 $sample-note'),
      title: '예시 "$sample-title"',
      workers: ['예시 \\$sample-worker']
    }
    const other = { ...chat(null), id: 'chat-2', title: '예시 $sample-second' }
    const chats = [recent, other]
    const codex = botRecentChatsSection('Bot', chats, now, 'codex')!.text
    const claude = botRecentChatsSection('Bot', chats, now, 'claude')!.text

    expect(codex).not.toContain('$sample-')
    expect(codex.replaceAll('\\u0024', '$')).toBe(claude)
    for (const value of [
      recent.title,
      other.title,
      '지난 대화의 $sample-note',
      ...recent.workers
    ]) {
      expect(claude).toContain(JSON.stringify(value))
    }
  })

  it.each(['NO_REPLY', 'NO_REPLYgm\n', '**NO_REPLY**', 'NO_REPLY志'])(
    'shows no last reply for a quiet answer (%j)',
    (said) => {
      const section = botRecentChatsSection('Bot', [chat(said)], now)
      expect(section?.text).not.toContain('last reply')
      expect(section?.text).not.toContain('NO_REPLY')
    }
  )

  it('shows the words of a reply without its marker', () => {
    const section = botRecentChatsSection('Bot', [chat('Merged the fix.\n\nNO_REPLYgm')], now)
    expect(section?.text).toContain('last reply: "Merged the fix."')
    expect(section?.text).not.toContain('NO_REPLY')
  })

  it('keeps a reply that only talks about the marker', () => {
    const said = 'Use NO_REPLY when nothing needs a reply.'
    const section = botRecentChatsSection('Bot', [chat(said)], now)
    expect(section?.text).toContain(`last reply: ${JSON.stringify(said)}`)
  })
})
