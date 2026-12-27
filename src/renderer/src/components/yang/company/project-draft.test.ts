// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { MAX_JOURNAL_ADDITIONS_CHARS } from '@/components/native-chat/drafts/native-chat-composer-draft-journal'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import { nativeChatComposerDraftWritesSettled } from '@/components/native-chat/drafts/native-chat-composer-draft-persistence'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/components/native-chat/drafts/native-chat-composer-draft-storage'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { clearNativeChatComposerDraftsForTests } from '@/components/native-chat/drafts/native-chat-draft-reset'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { noteRestoredNativeChatDraft } from '@/components/native-chat/drafts/native-chat-staged-upload-queue'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { currentDirectory } from './directory-store'
import { prepareEmptyGroupDraft } from './project-draft'

const group: BotGroup = {
  id: 'review',
  name: '校样',
  hostId: 'local',
  revision: 1,
  folder: 'review',
  folderWorkspaceId: 'review',
  createdAt: 1,
  members: [{ botId: 'author', sessionId: 'main' }],
  replyMode: { kind: 'mentions' },
  threads: ['first', 'second'].map((id) => ({
    id,
    createdAt: 1,
    title: '同名稿',
    members: [{ botId: 'author', sessionId: id }]
  }))
}
const images = [
  { id: 'original', path: '/original/star.png' },
  { id: 'reference', path: '/reference/star.png' }
] as const
const text = '只改中心宝石'
const read = (id: string) => readNativeChatComposerDraft(BOT_GROUP_DRAFT_SCOPE_PREFIX + id)
const profile = useAppStore.getState().activeOrcaProfileId
let storage: ReturnType<typeof createMemoryNativeChatComposerDraftStorage>

beforeEach(() => {
  useAppStore.setState({ activeOrcaProfileId: 'isolated-draft' })
  storage = createMemoryNativeChatComposerDraftStorage()
  setNativeChatComposerDraftStorageForTests(storage)
})

afterEach(async () => {
  await nativeChatComposerDraftWritesSettled()
  for (const topic of group.threads ?? []) {
    noteRestoredNativeChatDraft(BOT_GROUP_DRAFT_SCOPE_PREFIX + topic.id)
  }
  clearNativeChatComposerDraftsForTests()
  useAppStore.setState({ activeOrcaProfileId: profile })
})

it('restores the original before its references only in the selected thread', async () => {
  const directory = currentDirectory()
  const { signal } = new AbortController()
  await prepareEmptyGroupDraft({ directory, threadId: 'first' }, signal, async () => ({
    group,
    text,
    images
  }))
  await prepareEmptyGroupDraft({ directory, threadId: 'second' }, signal, async () => ({
    group,
    text: '另一个话题'
  }))
  expect(await nativeChatComposerDraftWritesSettled()).toBe(true)
  clearNativeChatComposerDraftsForTests()
  setNativeChatComposerDraftStorageForTests(storage)
  await hydrateNativeChatComposerDrafts()
  expect(read('first')).toMatchObject({ text, images })
  expect(read('second')).toMatchObject({ text: '另一个话题', images: [] })
  expect(read(group.id)).toMatchObject({ text: '', images: [] })
})

it('preserves a draft entered while preparing images without spilling into another topic', async () => {
  const order = { directory: currentDirectory(), threadId: 'first' }
  const { signal } = new AbortController()
  const request = prepareEmptyGroupDraft(order, signal, async () => {
    await prepareEmptyGroupDraft(order, signal, async () => ({ group, text: '刚写的意见' }))
    order.threadId = 'second'
    return { group, text, images }
  })
  await expect(request).rejects.toThrow()
  expect(read('first')).toMatchObject({ text: '刚写的意见', images: [] })
  expect(read('second')).toMatchObject({ text: '', images: [] })
})

it('keeps the text and images in the original composer if the journal cannot fit them', async () => {
  const order = { directory: currentDirectory(), threadId: 'first' }
  const { signal } = new AbortController()
  const long = 'a'.repeat(MAX_JOURNAL_ADDITIONS_CHARS + 1)
  await expect(
    prepareEmptyGroupDraft(order, signal, async () => ({ group, text: long, images }))
  ).rejects.toThrow()
  expect(read('first').text === long).toBe(true)
  expect(read('first').images).toEqual(images)
  expect(read('second')).toMatchObject({ text: '', images: [] })
})
