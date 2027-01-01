// @vitest-environment happy-dom
import { routeNativeChatHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'
import { resolveObjectURL } from 'node:buffer'
import { createHash } from 'node:crypto'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import { NativeChatDeferredMarkdownImage } from '@/components/native-chat/media/images/NativeChatDeferredMarkdownImage'
import {
  NativeChatMarkdownImageOwnerContext,
  type NativeChatMarkdownImageOwner
} from '@/components/native-chat/media/images/native-chat-markdown-image-owner'
import { ImageVisibilityObserver as IO } from '@/components/native-chat/media/images/native-chat-image-visibility-observer.test-fixture'
import { remarkNativeChatFileDestinations } from '@/components/native-chat/markdown/native-chat-markdown-file-destinations'
import { readLocalImagePreview } from '@/components/editor/document-images/local-image-src-reader'
import { resetLocalImageCacheState } from '@/components/editor/document-images/local-image-src-cache'
import { receiptImages } from './ReceiptImage'

vi.mock('@/components/editor/document-images/local-image-src-reader', () => ({
  readLocalImagePreview: vi.fn()
}))
vi.mock('@/diagnostics/crash-reporting/crash-breadcrumb-recorder', () => ({
  recordRendererCrashBreadcrumb: vi.fn()
}))
const payload = {
  isBinary: true,
  content:
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAAScY42YAAAAAElFTkSuQmCC',
  mimeType: 'image/png'
}
const reader = vi.mocked(readLocalImagePreview)
const files = {
  worktreeId: 'chat',
  worktreePath: 'F:/chat',
  pathBase: 'F:/member',
  runtimeEnvironmentId: null,
  sourceTabId: 'group'
}
const owner = {
  fileLinkContext: files,
  runtimeContext: {
    target: { kind: 'local' },
    expectedExecutionHostId: 'local',
    worktreeId: 'member',
    worktreePath: 'F:/member'
  },
  sessionId: 'seat',
  isVisible: true
} satisfies NativeChatMarkdownImageOwner
const paths = ['F:/old/a/settled.png', 'F:/old/b/settled.png']
const turn: BotGroupTurn = {
  botId: 'reader',
  botName: 'B',
  operationId: 'forward',
  avatar: null,
  agent: 'codex',
  sessionId: 'seat',
  reply: `[desk](F:/old/desk.md) ${paths.map((p) => `[picture](${p})`).join(' ')}`
}
const relay = { person: turn.botId, author: turn.botName, operation: turn.operationId }
const sources = paths.map((p) => ({
  ...relay,
  sourceSha256: createHash('sha256').update(normalizeRuntimePathForComparison(p)).digest('hex'),
  path: p.replace('/old/', '/new/'),
  sha256: createHash('sha256').update(Buffer.from(payload.content, 'base64')).digest('hex')
}))
const row: Delivery = {
  id: 'one',
  room: 'topic',
  person: 'author',
  author: 'A',
  operation: 'original',
  original: 'F:/new/desk.md',
  filename: 'desk.md',
  bytes: 22,
  recorded: 1,
  adopted: null,
  relays: [relay],
  imageSources: sources
}

beforeEach(() => {
  // happy-dom cannot fetch blob: URLs. Read the actual URL's registered bytes.
  vi.stubGlobal('fetch', async (url: string) => {
    const blob = resolveObjectURL(url)
    if (!blob) {
      throw new Error('Unexpected image URL')
    }
    return new Response(await blob.arrayBuffer())
  })
  reader.mockReset().mockResolvedValue(payload)
  vi.stubGlobal('IntersectionObserver', IO)
})
afterEach(() => {
  cleanup()
  resetLocalImageCacheState()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mount(path: string, edition = row) {
  const paragraph = {
    type: 'paragraph',
    children: [{ type: 'link', url: path, children: [{ type: 'text', value: 'picture' }] }]
  }
  const doc = { type: 'root', children: [paragraph] }
  remarkNativeChatFileDestinations()(doc)
  const image = doc.children[1].children[0]
  expect(image.type).toBe('image')
  expect(routeNativeChatHref(doc.children[0].children[0].url)).toMatchObject({
    kind: 'file',
    pathText: path
  })
  const preview = receiptImages([edition], row.room, turn, files)
  const { container } = render(
    <NativeChatMarkdownImageOwnerContext value={{ ...owner, preview }}>
      <NativeChatDeferredMarkdownImage src={image.url} alt="" />
    </NativeChatMarkdownImageOwnerContext>
  )
  expect(reader).not.toHaveBeenCalled()
  act(() => IO.current.emit(container.querySelector('span[role=img]')!, true))
  const button = container.querySelector('button')
  if (button) {
    act(() => IO.current.emit(button, true))
  }
  return container
}

it.each(paths)('previews the migrated bytes of the corresponding reply link %s', async (path) => {
  const container = mount(path)
  await waitFor(() => expect(container.querySelector('img')?.src).toMatch(/^blob:/))
  expect(reader).toHaveBeenCalledTimes(1)
  const [file, , runtime, access] = reader.mock.calls[0]
  expect(file).toBe(path.replace('/old/', '/new/'))
  expect(runtime?.worktreeId).toBe('member')
  expect(access?.kind).toBe('chat-image')
})

it('does not substitute another person, room, operation, path or withdrawn answer', () => {
  const find = (t = turn, r = row, room = r.room) => receiptImages([r], room, t, files)
  expect(find({ ...turn, botId: 'other' })).toBeUndefined()
  expect(find({ ...turn, operationId: 'other' })).toBeUndefined()
  expect(find({ ...turn, revoked: true })).toBeUndefined()
  expect(find(turn, row, 'parent')).toBeUndefined()
  expect(
    find(turn, { ...row, relays: [{ ...relay, original: 'F:/elsewhere/desk.md' }] })
  ).toBeUndefined()
  expect(find(turn, { ...row, imageSources: undefined })).toBeUndefined()
  expect(find()?.('F:/other/a/settled.png')).toBeUndefined()
  expect(find({ ...turn, reply: '[desk](F:/old/desk.md)' })?.(paths[0])).toBeUndefined()
  expect(find()?.('https://example.org/settled.png')).toBeUndefined()
})

it('never falls back to the old root when the mapped image is ambiguous or unavailable', () => {
  for (const items of [[sources[0], sources[0]], [{ ...sources[0], path: null }]]) {
    const container = mount(paths[0], { ...row, imageSources: items })
    expect(container.textContent).toBe('settled.png')
    expect(reader).not.toHaveBeenCalled()
    cleanup()
  }
})

it('keeps a non-imported link on the original file and preserves author-only images', async () => {
  const container = mount(paths[1], { ...row, imageSources: undefined })
  await waitFor(() => expect(container.querySelector('img')?.src).toMatch(/^blob:/))
  expect(reader.mock.calls[0][0]).toBe(paths[1])
  const creator = { ...turn, botId: row.person, operationId: row.operation }
  const author = { ...sources[0], person: row.person, operation: row.operation }
  const edition = { ...row, imageSources: [author] }
  expect(receiptImages([edition], row.room, creator, files)?.(paths[0])).toBeDefined()
  expect(receiptImages([edition], row.room, turn, files)).toBeUndefined()
})

it('withholds changed bytes without retrying the historical address', async () => {
  const checked = vi.spyOn(crypto.subtle, 'digest')
  const container = mount(paths[0], {
    ...row,
    imageSources: [{ ...sources[0], sha256: '0'.repeat(64) }]
  })
  await waitFor(() => expect(checked).toHaveBeenCalled())
  await act(async () => {
    await checked.mock.results[0].value
  })
  expect(container.textContent).toBe('settled.png')
  expect(reader).toHaveBeenCalledTimes(1)
  expect(reader.mock.calls[0][0]).toBe(sources[0].path)
})
