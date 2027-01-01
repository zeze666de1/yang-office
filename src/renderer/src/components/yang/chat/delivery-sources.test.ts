import { expect, it } from 'vitest'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { resolveNativeChatFileLink } from '@/components/native-chat/links/actions/native-chat-file-link'
import {
  deliverySources,
  frozenDelivery,
  pendingCopies,
  receiptWorkingFile
} from './delivery-sources'

it('retains the native image once when its Windows link is also posted, including after transcript collapse', () => {
  const turn: BotGroupTurn = {
    operationId: 'draw-1',
    botId: 'artist',
    botName: '画师',
    agent: 'codex',
    avatar: null,
    sessionId: 'seat',
    reply: '[原图](F:/generated_images/one/star.png)'
  }
  const context = { worktreePath: 'F:/work', worktreeId: 'ws', runtimeEnvironmentId: null }
  const original = 'F:\\generated_images\\one\\star.png'
  const full = deliverySources(
    'topic',
    turn,
    [
      {
        itemId: 'image',
        revision: 1,
        sequence: 1,
        observedAt: 1,
        body: {
          kind: 'message',
          role: 'assistant',
          blocks: [
            { type: 'text', text: '', presentation: 'generated-image' },
            { type: 'image-ref', path: original }
          ]
        }
      }
    ],
    context
  )
  expect(full).toEqual([
    {
      room: 'topic',
      person: 'artist',
      author: '画师',
      operation: 'draw-1#image',
      original,
      image: true
    }
  ])
  const row: Delivery = {
    id: 'v1',
    room: 'topic',
    person: 'artist',
    author: '画师',
    operation: 'draw-1#image',
    original,
    filename: 'star.png',
    bytes: 100,
    recorded: 10,
    adopted: null
  }
  const [link] = deliverySources('topic', turn, [], context)
  expect(frozenDelivery([row], link)).toBe(row)
  for (const other of [
    { ...row, room: 'other' },
    { ...row, person: 'other' },
    { ...row, operation: 'draw-10#image' },
    { ...row, original: 'F:/generated_images/two/star.png' }
  ]) {
    expect(frozenDelivery([other], link)).toBeUndefined()
  }
  expect(frozenDelivery([row], { ...full[0], operation: 'draw-1#other' })).toBeUndefined()
})

it('offers one manual pickup for the exact path in a room, retaining both attributed replies', () => {
  const job = {
    person: 'works',
    author: '工务',
    operation: 'first',
    room: 'topic',
    original: 'F:/样本/门牌.svg'
  }
  const ref = { person: 'gm', author: '主责', operation: 'return' }
  const forward = { ...job, ...ref }
  const both = [job, forward]
  expect(pendingCopies(both, [])).toEqual([both])
  const saved: Delivery = {
    ...job,
    id: 'v1',
    filename: '门牌.svg',
    bytes: 10,
    recorded: 15,
    adopted: null,
    relays: [ref]
  }
  expect(pendingCopies(both, [saved])).toEqual([])
  expect(frozenDelivery([saved], forward)).toBe(saved)
  expect(frozenDelivery([saved], { ...forward, room: 'elsewhere' })).toBeUndefined()
  expect(frozenDelivery([saved], { ...forward, person: 'other' })).toBeUndefined()
  expect(frozenDelivery([saved], { ...forward, operation: 'next' })).toBeUndefined()
})

it('matches an intact cabinet mention only on its own reply, path and edition', () => {
  const original = 'F:/user/office-deliveries/v1/讲师稿.md'
  const ref = { person: 'review', author: '质审', operation: 'explain', original }
  const source = { ...ref, room: 'lesson' }
  const saved: Delivery = {
    ...source,
    id: 'v1',
    original: 'F:/work/讲师稿.md',
    operation: 'first',
    filename: '讲师稿.md',
    bytes: 16,
    recorded: 1,
    adopted: null,
    sha256: 'a'.repeat(64),
    integrity: 'verified',
    relays: [{ ...ref, original: original.replaceAll('/', '\\') }]
  }
  expect(pendingCopies([source], [saved])).toEqual([])
  expect(frozenDelivery([saved], { ...source, original: saved.original })).toBeUndefined()
  for (const other of [
    { ...source, room: 'other' },
    { ...source, person: 'other' },
    { ...source, operation: 'later' },
    { ...source, original: original.replace('/v1/', '/v2/') },
    { ...source, original: original.replace('/user/', '/other/') }
  ]) {
    expect(frozenDelivery([saved], other)).toBeUndefined()
  }
  for (const patch of [
    { id: 'v2' },
    { person: 'other' },
    { sha256: null },
    { integrity: 'changed' },
    { integrity: 'legacy' },
    { integrity: undefined },
    {
      relays: [
        { ...ref, operation: 'other' },
        { ...ref, person: 'other' }
      ]
    }
  ] satisfies Partial<Delivery>[]) {
    expect(frozenDelivery([{ ...saved, ...patch }], source)).toBeUndefined()
  }
})

it('keeps a moved working draft on its own operation and never borrows another relay path', () => {
  const turn: BotGroupTurn = {
    botId: 'author',
    botName: '值班',
    operationId: 'write',
    avatar: null,
    agent: 'codex',
    sessionId: 'seat',
    reply: '[交接](F:/old/交接.md)'
  }
  const relay = { person: 'next', author: '值班', operation: 'relay' }
  const row: Delivery = {
    id: 'v1',
    room: 'topic',
    person: turn.botId,
    author: turn.botName,
    operation: turn.operationId,
    original: 'F:\\new\\交接.md',
    filename: '交接.md',
    bytes: 20,
    recorded: 1,
    adopted: null,
    relays: [relay]
  }
  const context = {
    worktreeId: 'chat',
    worktreePath: 'F:/chat',
    pathBase: 'F:/actor',
    runtimeEnvironmentId: null
  }
  const opener = {
    resolvePath: (href: string) => resolveNativeChatFileLink(href, context)?.absolutePath ?? null
  }
  const lookup = (t: BotGroupTurn, edition = row, room = row.room) =>
    receiptWorkingFile(edition, room, t, opener)?.path
  const same = { ...turn, botId: relay.person, operationId: relay.operation }
  expect(lookup(turn)).toBe('F:/new/交接.md')
  expect(lookup(same)).toBe('F:/new/交接.md')
  expect(lookup({ ...turn, reply: '[交接](f:/NEW/交接.md)' })).toBeUndefined()
  expect(lookup({ ...turn, botId: relay.person })).toBeUndefined()
  expect(lookup({ ...turn, operationId: relay.operation })).toBeUndefined()
  expect(lookup({ ...turn, revoked: true })).toBeUndefined()
  expect(lookup(turn, row, 'elsewhere')).toBeUndefined()
  expect(lookup(turn, { ...row, original: '交接.md' })).toBeUndefined()
  expect(
    lookup(same, { ...row, relays: [{ ...relay, original: 'F:/cabinet/v1/交接.md' }] })
  ).toBeUndefined()
  expect(lookup(turn, { ...row, original: 'F:\\new\\交接#L3.md' })).toBe('F:/new/交接#L3.md')
  const old = deliverySources(row.room, turn, [], context)
  expect(pendingCopies(old, [row])).toEqual([old])
})
