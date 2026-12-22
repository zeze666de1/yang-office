import { expect, it } from 'vitest'
import type { BotGroupTurn } from '../../../../../shared/bots/bot-group'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { deliverySources, frozenDelivery, pendingCopies } from './delivery-sources'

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
