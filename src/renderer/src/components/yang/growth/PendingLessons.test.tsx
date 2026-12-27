// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { getIntlLocale, setRendererUiLanguage } from '@/i18n/i18n'
import { normalizeSupportedUiLocale } from '../../../../../shared/i18n/ui-locale'
import { useAppStore } from '@/store'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { readHostBots } from '@/lib/bot-catalog'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { clearNativeChatComposerDraftsForTests } from '@/components/native-chat/drafts/native-chat-draft-reset'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/components/native-chat/drafts/native-chat-composer-draft-storage'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import {
  readNativeChatComposerDraft,
  updateNativeChatComposerDraft
} from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { currentDirectory } from '../company/directory-store'
import { withRoomSources } from '../chat/room-sources'
import { updateDesk } from '../chat/inbox-store'
import { getKnowledgeContext } from '../knowledge/context'
import { header } from '../../../../../shared/yang-knowledge/context'
import { lessonTag, pendingTag, practice, roomsFor } from './lesson'
import { PendingLessons } from './PendingLessons'
import { lessonOrigin, rememberLesson } from './lesson-origin'

vi.mock('@/lib/bot-catalog', () => ({ readHostBots: vi.fn() }))
vi.mock('@/lib/bot-group-catalog-snapshot', () => ({ readBotGroupsOnHost: vi.fn() }))
vi.mock('../chat/inbox-store', () => ({ updateDesk: vi.fn() }))
vi.mock('../knowledge/context', () => ({ getKnowledgeContext: vi.fn() }))

const activeOrcaProfileId = useAppStore.getState().activeOrcaProfileId
afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
  useAppStore.setState({ activeOrcaProfileId })
})

function fixture() {
  useAppStore.setState({ activeOrcaProfileId: 'local-lesson-drafts' })
  vi.mocked(readHostBots).mockReturnValue([
    makeTestBot({ id: 'learner', name: '质量' }),
    makeTestBot({ id: 'mentor', name: '师傅' })
  ])
  const members = [{ botId: 'learner', sessionId: 's' }]
  const group: BotGroup = {
    id: 'group',
    name: '校样',
    hostId: 'local',
    revision: 1,
    folder: 'group',
    folderWorkspaceId: 'workspace',
    createdAt: 1,
    members,
    threads: [{ id: 'topic', title: '试样', members, createdAt: 1 }],
    replyMode: { kind: 'all' }
  }
  const row = {
    id: 'original',
    person: 'mentor',
    author: '师傅',
    room: 'other',
    operation: 'first',
    original: 'F:/sample.md',
    filename: 'sample.md',
    bytes: 1,
    sha256: 'a'.repeat(64),
    recorded: 1,
    adopted: 2
  }
  const company = { directory: currentDirectory(), groups: [group], bots: [{ id: 'learner' }] }
  const seat = roomsFor([group], company.directory, 'learner').find((s) => s.roomId === 'topic')!
  const record = (text: string, single = false) => {
    const owner = {
      executionHostId: group.hostId,
      workspaceId: folderWorkspaceKey(group.folderWorkspaceId)
    }
    updateNativeChatComposerDraft(
      BOT_GROUP_DRAFT_SCOPE_PREFIX + seat.roomId,
      { text, owner },
      'immediate'
    )
    rememberLesson(row, seat, text, single)
    return lessonOrigin(seat.roomId, text)
  }
  return { group, company, seat, row, record }
}

it('rechecks a pending excerpt and adoption without forwarding the original file', async () => {
  const language = normalizeSupportedUiLocale(getIntlLocale())
  onTestFinished(() => setRendererUiLanguage(language))
  await setRendererUiLanguage('zh')
  const { group, company, seat, row, record } = fixture()
  setNativeChatComposerDraftStorageForTests(createMemoryNativeChatComposerDraftStorage())
  await hydrateNativeChatComposerDrafts()
  const home = { ...group, id: row.room, members: [{ botId: row.person, sessionId: 'old' }] }
  vi.mocked(readBotGroupsOnHost).mockReturnValue([group, { ...home, threads: [] }])
  vi.mocked(updateDesk).mockResolvedValue([{ ...row, fileReference: 'private-copy' }])
  const excerpt = `${header}\n{"excerpt":"核量"}`
  vi.mocked(getKnowledgeContext).mockResolvedValue({
    text: excerpt,
    references: [],
    unavailable: 0
  })
  const draft = (context: string) =>
    practice(row, seat, '校样', '先核量', context).replace(
      lessonTag(row, seat),
      pendingTag(row, seat)
    )
  const prepare = (text: string, single = false) =>
    withRoomSources({
      directory: company.directory,
      group,
      team: [{ id: 'learner', name: '质量' }],
      personId: 'learner',
      taskId: seat.roomId,
      addressed: `@质量 ${text}`,
      lesson: record(`@质量 ${text}`, single),
      intent: text
    })
  expect(await prepare(draft(''))).not.toContain(excerpt)
  expect(getKnowledgeContext).not.toHaveBeenCalled()
  const text = draft(excerpt)
  const reviewed = await prepare(text)
  expect(reviewed).toContain(lessonTag(row, seat))
  expect(reviewed).toContain(excerpt)
  expect(reviewed).not.toContain('private-copy')
  await expect(prepare(`${text} ${row.original}`)).rejects.toThrow('原件链接')
  const other = '{"excerpt":"其他做法"}'
  const both = `${header}\n${other}\n{"excerpt":"核量"}`
  vi.mocked(getKnowledgeContext).mockResolvedValue({ text: both, references: [], unavailable: 0 })
  await expect(prepare(text)).rejects.toThrow('原库引用')
  await expect(prepare(text, true)).resolves.toBe(reviewed)
  await expect(prepare(draft(both), true)).rejects.toThrow('原库引用')
  vi.mocked(getKnowledgeContext).mockResolvedValue({
    text: `${header}\n${other}`,
    references: [],
    unavailable: 0
  })
  await expect(prepare(text, true)).rejects.toThrow('原库引用')
  vi.mocked(getKnowledgeContext).mockResolvedValue({ text: '', references: [], unavailable: 0 })
  await expect(prepare(text)).rejects.toThrow('原库引用')
  vi.mocked(updateDesk).mockResolvedValue([{ ...row, adopted: null }])
  await expect(prepare(draft(''))).rejects.toThrow('采用')
})

it('withdraws only the inspected lesson, preserving later typing and a sibling draft', async () => {
  const { group, company, seat, row, record } = fixture()
  setNativeChatComposerDraftStorageForTests(createMemoryNativeChatComposerDraftStorage())
  await hydrateNativeChatComposerDrafts()
  const key = BOT_GROUP_DRAFT_SCOPE_PREFIX + seat.roomId
  const sibling = BOT_GROUP_DRAFT_SCOPE_PREFIX + group.id
  const original = pendingTag(row, seat)
  expect(pendingTag({ ...row, adopted: 3 }, seat)).not.toBe(original)
  record(original)
  updateNativeChatComposerDraft(sibling, { text: '另一个草稿' }, 'immediate')
  const view = render(<PendingLessons row={row} company={company} onProject={vi.fn()} />)
  fireEvent.click(view.getByText('查待发带教草稿'))
  const remove = await view.findByText('撤下这份草稿')
  updateNativeChatComposerDraft(key, { text: `${original} 补充` }, 'immediate')
  fireEvent.click(remove)
  await view.findByRole('alert')
  expect(readNativeChatComposerDraft(key).text).toContain('补充')
  updateNativeChatComposerDraft(key, { text: original }, 'immediate')
  fireEvent.click(view.getByText('查待发带教草稿'))
  await view.findByText(/未找到可核对的原草稿/)
  expect(readNativeChatComposerDraft(key).text).toBe(original)
  record(original)
  fireEvent.click(view.getByText('查待发带教草稿'))
  fireEvent.click(await view.findByText('撤下这份草稿'))
  await waitFor(() => expect(readNativeChatComposerDraft(key).text).toBe(''))
  expect(readNativeChatComposerDraft(sibling).text).toBe('另一个草稿')
})
