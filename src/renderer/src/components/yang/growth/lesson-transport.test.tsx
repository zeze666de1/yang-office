// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { readHostBots } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { dispatchNativeChatStructuredComposerText } from '@/components/native-chat/composer/submit/native-chat-structured-composer-dispatch'
import { captureNativeChatComposerSubmission } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { clearNativeChatComposerDraftsForTests } from '@/components/native-chat/drafts/native-chat-draft-reset'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/components/native-chat/drafts/native-chat-composer-draft-storage'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import {
  finishNativeChatComposerSubmission,
  readNativeChatComposerDraft,
  updateNativeChatComposerDraft
} from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { currentDirectory } from '../company/directory-store'
import { prepareEmptyGroupDraft } from '../company/project-draft'
import { officeRouting } from '../chat/room-routing'
import { updateDesk } from '../chat/inbox-store'
import { getKnowledgeContext } from '../knowledge/context'
import { header } from '../../../../../shared/yang-knowledge/context'
import { lessonOrder, lessonTag, pendingTag, practice, roomsFor, teaching } from './lesson'
import { lessonOrigin, rememberLesson } from './lesson-origin'
import { lessonRouting } from './lesson-routing'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { useBotGroupComposerTransport } from '@/components/bots/use-bot-group-composer-transport'

vi.mock('@/lib/bot-catalog', () => ({ readHostBots: vi.fn() }))
vi.mock('@/lib/bot-group-catalog-snapshot', () => ({ readBotGroupsOnHost: vi.fn() }))
vi.mock('../chat/inbox-store', () => ({ updateDesk: vi.fn() }))
vi.mock('../knowledge/context', () => ({ getKnowledgeContext: vi.fn() }))
const rpc = vi.hoisted(() => vi.fn(async () => ({ message: { id: 'synthetic' } })))
vi.mock('@/lib/bot-hosts', () => ({
  botTarget: () => ({ kind: 'local' }),
  callBotRpc: rpc
}))
vi.mock('@/components/bots/use-bot-host-label', () => ({ useBotHostLabel: () => 'Local' }))
vi.mock('@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability', () => ({
  useStructuredAgentSessionHostCapabilityState: () => 'supported'
}))
vi.mock('@/components/native-chat/host-access/use-native-chat-host-outage', () => ({
  useNativeChatHostOutage: () => null
}))

const bot = makeTestBot({ id: 'maker', name: '同事' })
const group: BotGroup = {
  id: 'trial',
  name: '校样',
  hostId: 'local',
  revision: 1,
  folder: 'trial',
  folderWorkspaceId: 'test',
  createdAt: 1,
  members: [{ botId: bot.id, sessionId: 'seat' }],
  replyMode: { kind: 'mentions' }
}

const scope = BOT_GROUP_DRAFT_SCOPE_PREFIX + group.id
const row = {
  id: 'sample',
  room: 'other',
  person: 'teacher',
  original: 'F:/private.md',
  filename: 'private.md',
  author: '师傅',
  operation: 'first',
  sha256: 'b'.repeat(64),
  bytes: 1,
  recorded: 1,
  adopted: 2,
  fileReference: 'private-file'
}
const home = { ...group, id: row.room, members: [{ botId: row.person, sessionId: 's1' }] }
const excerpt = `${header}\n{"excerpt":"先核量"}`
const owner = {
  executionHostId: group.hostId,
  workspaceId: folderWorkspaceKey(group.folderWorkspaceId)
}
const teacher = makeTestBot({ id: row.person, name: row.author })
const activeOrcaProfileId = useAppStore.getState().activeOrcaProfileId
afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
  useAppStore.setState({ activeOrcaProfileId })
  vi.clearAllMocks()
})

it('keeps a follow-up on the original teaching request without inviting another colleague', () => {
  const room = { ...home, members: [...home.members, ...group.members] }
  const directory = currentDirectory()
  const seat = roomsFor([room], directory, teacher.id)[0]
  const original = teaching(row, seat, row.fileReference)
  expect(teaching(row, seat, row.fileReference, '   ')).toBe(original)
  const body = teaching(row, seat, row.fileReference, ' @同事 退回的要扣掉吗？ ')
  const office = { state: 'ready', directory, bots: [teacher, bot], problem: undefined }
  const draft = lessonOrder(office, seat, body)
  expect(draft.expectedLeadId).toBe(teacher.id)
  expect(draft.project.brief.match(/@/g)).toHaveLength(1)
  expect(draft.project.brief).toContain(lessonTag(row, seat))
  expect(draft.project.brief).toContain('＠同事 退回的要扣掉吗？')
  expect(draft.project.brief.endsWith(row.fileReference)).toBe(true)
  expect(() => teaching(row, seat, row.fileReference, pendingTag(row, seat))).toThrow()
})

async function fixture(office = false) {
  useAppStore.setState({ activeOrcaProfileId: 'isolated-trial' })
  const storage = createMemoryNativeChatComposerDraftStorage()
  setNativeChatComposerDraftStorageForTests(storage)
  await hydrateNativeChatComposerDrafts()
  vi.mocked(readHostBots).mockReturnValue([bot, teacher])
  vi.mocked(readBotGroupsOnHost).mockReturnValue([group, home])
  vi.mocked(updateDesk).mockResolvedValue([row])
  vi.mocked(getKnowledgeContext).mockResolvedValue({
    text: excerpt,
    references: [],
    unavailable: 0
  })
  const seat = roomsFor([group], currentDirectory(), bot.id)[0]
  const tag = lessonTag(row, seat)
  const text = `@同事 ${practice(row, seat, '校样', '', excerpt).replace(tag, pendingTag(row, seat))}`
  const write = (value: string) =>
    updateNativeChatComposerDraft(scope, { text: value, owner }, 'immediate')
  await prepareEmptyGroupDraft(
    { directory: currentDirectory() },
    new AbortController().signal,
    async () => ({ group, text })
  )
  rememberLesson(row, seat, text)
  const onError = vi.fn()
  const routing = office
    ? officeRouting(currentDirectory(), group, group.id, [bot])
    : lessonRouting(group.id)
  const { result } = renderHook(() =>
    useBotGroupComposerTransport({
      roomId: group.id,
      threadId: undefined,
      group,
      bots: [bot],
      chosen: undefined,
      onSent: vi.fn(),
      onError,
      routing
    })
  )
  async function send() {
    let accepted = false
    await act(async () => {
      const submission = captureNativeChatComposerSubmission(scope)
      const response = await dispatchNativeChatStructuredComposerText(
        result.current.transport,
        readNativeChatComposerDraft(scope).text,
        [],
        [],
        {},
        () => write('')
      )
      accepted = response.accepted
      finishNativeChatComposerSubmission(scope, submission, !accepted)
    })
    return accepted
  }
  return { text, tag, send, write, storage }
}

it('hands back the exact refused submission and checks it on every retry', async () => {
  const { send, text, tag } = await fixture()
  vi.mocked(getKnowledgeContext).mockResolvedValue({ text: '', references: [], unavailable: 0 })
  expect(await send()).toBe(false)
  expect(readNativeChatComposerDraft(scope).text).toBe(text)
  expect(lessonOrigin(group.id, text)?.rowId).toBe(row.id)
  expect(await send()).toBe(false)
  expect(rpc).not.toHaveBeenCalled()
  vi.mocked(getKnowledgeContext).mockResolvedValue({
    text: excerpt,
    references: [],
    unavailable: 0
  })
  expect(await send()).toBe(true)
  expect(rpc).toHaveBeenCalledOnce()
  expect(JSON.stringify(rpc.mock.calls)).toContain(tag)
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(row.fileReference)
})

it('refuses withdrawal, re-adoption, a replacement version and a new session', async () => {
  const { send } = await fixture()
  for (const change of [{ adopted: null }, { adopted: 3 }, { sha256: 'c'.repeat(64) }]) {
    vi.mocked(updateDesk).mockResolvedValue([{ ...row, ...change }])
    expect(await send()).toBe(false)
  }
  vi.mocked(updateDesk).mockResolvedValue([row])
  vi.mocked(readBotGroupsOnHost).mockReturnValue([group])
  expect(await send()).toBe(false)
  vi.mocked(readBotGroupsOnHost).mockReturnValue([
    { ...group, members: [{ botId: bot.id, sessionId: 'new' }] },
    home
  ])
  expect(await send()).toBe(false)
  vi.mocked(readHostBots).mockReturnValue([bot, teacher, { ...bot, id: 'namesake' }])
  vi.mocked(readBotGroupsOnHost).mockReturnValue([
    { ...group, members: [...group.members, { botId: 'namesake', sessionId: 'new' }] },
    home
  ])
  expect(await send()).toBe(false)
  expect(rpc).not.toHaveBeenCalled()
})

it('keeps the saved version through hydration and never identifies it in another company', async () => {
  const { text, send, storage } = await fixture()
  const proof = lessonOrigin(group.id, text)
  expect(proof?.rowId).toBe(row.id)
  useAppStore.setState({ activeOrcaProfileId: 'different-company' })
  expect(lessonOrigin(group.id, text)).toBeUndefined()
  useAppStore.setState({ activeOrcaProfileId: 'isolated-trial' })
  clearNativeChatComposerDraftsForTests()
  setNativeChatComposerDraftStorageForTests(storage)
  await hydrateNativeChatComposerDrafts()
  expect(lessonOrigin(group.id, text)).toEqual(proof)
  vi.mocked(updateDesk).mockResolvedValue([])
  expect(await send()).toBe(false)
  expect(rpc).not.toHaveBeenCalled()
})

it.each([true, false])('rechecks a handoff at final reference, office=%s', async (office) => {
  const { send } = await fixture(office)
  vi.mocked(updateDesk)
    .mockResolvedValueOnce([row])
    .mockResolvedValueOnce([{ ...row, id: 'same-filename-new-edition' }])
  expect(await send()).toBe(false)
  expect(updateDesk).toHaveBeenLastCalledWith({ action: 'reference', room: row.room, id: row.id })
  vi.mocked(updateDesk)
    .mockResolvedValueOnce([row])
    .mockResolvedValueOnce([{ ...row, operation: 'different-turn' }])
  expect(await send()).toBe(false)
  vi.mocked(updateDesk)
    .mockResolvedValueOnce([row])
    .mockImplementationOnce(async () => {
      vi.mocked(readHostBots).mockReturnValue([bot, { ...teacher, paused: true }])
      return [row]
    })
  expect(await send()).toBe(false)
  expect(rpc).not.toHaveBeenCalled()
  vi.mocked(readHostBots).mockReturnValue([bot, teacher])
  vi.mocked(updateDesk).mockResolvedValueOnce([
    { ...row, relays: [{ person: 'helper', operation: 'relay', author: '帮手' }] }
  ])
  expect(await send()).toBe(true)
  expect(rpc).toHaveBeenCalledOnce()
})

it('preserves personal typing during refusal without marking it as a new lesson', async () => {
  const { send, text, write } = await fixture()
  vi.mocked(updateDesk).mockImplementationOnce(async () => {
    write('自己写的后续安排')
    return []
  })
  expect(await send()).toBe(false)
  const restored = readNativeChatComposerDraft(scope).text
  expect(restored).toContain('自己写的后续安排')
  expect(restored).toContain(text)
  expect(lessonOrigin(group.id, restored)).toBeUndefined()
  expect(rpc).not.toHaveBeenCalled()
})

it('does not treat an identical new copy as the original lesson', async () => {
  const { send, text, write } = await fixture()
  write('')
  write(text)
  vi.mocked(updateDesk).mockResolvedValue([])
  expect(lessonOrigin(group.id, text)).toBeUndefined()
  expect(await send()).toBe(true)
  expect(updateDesk).not.toHaveBeenCalled()
  expect(rpc).toHaveBeenCalledOnce()
})
