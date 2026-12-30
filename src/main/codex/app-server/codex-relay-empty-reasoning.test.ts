import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { RelayedProviderOutput } from '../../provider-relay/relayed-provider-output'
import { createCodexRelayAckFloor } from './codex-relay-ack-floor'
const item = (method: string, id: string, status = 'inProgress') =>
  JSON.stringify({
    method,
    params: { threadId: 't', turnId: 'u', item: { type: 'agentMessage', id, status } }
  })

describe('Codex empty reasoning interrupted by a steer', () => {
  const start = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      method: 'item/started',
      params: {
        threadId: 't',
        turnId: 'u',
        item: {
          id: 'r',
          type: 'reasoning',
          content: [],
          summary: [],
          startedAtMs: 1,
          completedAtMs: null,
          ...overrides
        }
      }
    })
  const done = (status = 'completed', threadId = 't', id = 'u') =>
    JSON.stringify({
      method: 'turn/completed',
      params: { threadId, turn: { id, status, error: null } }
    })

  it('retains the empty start until the reader consumes the matching successful turn end', () => {
    const floor = createCodexRelayAckFloor()
    floor.observe(50, start())
    floor.observe(58, start({ type: 'userMessage', id: 's' }))
    floor.observe(59, item('item/completed', 's', 'completed'))
    floor.observe(69, start({ id: 'r2' }))
    floor.observe(70, item('item/completed', 'r2', 'completed'))
    floor.observe(71, item('item/started', 'a'))
    floor.observe(577, item('item/completed', 'a', 'completed'))
    expect(floor.floor(577)).toBe(50)
    floor.observe(582, done())
    expect(floor.floor(581)).toBe(50)
    expect(floor.floor(582)).toBeNull()
    expect(floor.floor(592)).toBeNull()
  })

  it.each(['textDelta', 'summaryTextDelta', 'summaryPartAdded'])(
    'retains reasoning with %s',
    (kind) => {
      const floor = createCodexRelayAckFloor()
      floor.observe(1, start())
      floor.observe(
        2,
        JSON.stringify({
          method: `item/reasoning/${kind}`,
          params: { threadId: 't', turnId: 'u', itemId: 'r' }
        })
      )
      floor.observe(3, done())
      expect(floor.floor(3)).toBe(1)
    }
  )

  it('never releases a live row, a partial start, or a command on turn end', () => {
    for (const input of [
      { content: [{}] },
      { summary: [{}] },
      { content: null },
      { summary: undefined },
      { unexpected: 1 },
      { type: 'agentMessage' },
      { type: 'plan' },
      { type: 'commandExecution' }
    ]) {
      const floor = createCodexRelayAckFloor()
      floor.observe(1, start(input))
      floor.observe(2, done())
      expect(floor.floor(2)).toBe(1)
    }
  })

  it('does not infer a successful turn from a different scope, error, or incomplete record', () => {
    const floor = createCodexRelayAckFloor()
    floor.observe(1, start())
    const cases = [
      done('completed', 'other'),
      done('completed', 't', 'other'),
      done('interrupted'),
      done('failed'),
      done().replace('null', '{}'),
      done().replace('"error":null', '"items":[{}]'),
      done().slice(0, -1)
    ]
    cases.forEach((line, n) => floor.observe(n + 2, line))
    expect(floor.floor(1 + cases.length)).toBe(1)
  })

  it('does not clear a prior cut on a successful turn end', () => {
    const floor = createCodexRelayAckFloor()
    floor.observe(1, start())
    floor.released?.(1)
    floor.observe(2, done())
    floor.floor(2)
    expect(floor.cutKeys?.()).toEqual([JSON.stringify(['t', 'r'])])
  })

  it('leaves multiple open items replayable even after a turn end', () => {
    const floor = createCodexRelayAckFloor()
    floor.observe(1, start())
    floor.observe(2, start({ id: 'cmd', type: 'commandExecution' }))
    floor.observe(3, done())
    expect(floor.floor(3)).toBe(1)
  })

  it('keeps the original hold during a rejected barrier and replays from scratch on reattach', async () => {
    const acks: [number, number | undefined][] = []
    const attach = (durable: () => Promise<boolean>) => {
      const output = new RelayedProviderOutput({
        stdout: new Readable({ read() {} }),
        ackFloor: createCodexRelayAckFloor(),
        durable,
        ack: async (seq, keepFrom) => {
          acks.push([seq, keepFrom])
        }
      })
      output.restartAt(0)
      return output
    }
    let failed = false
    const first = attach(async () => {
      if (failed) {
        throw new Error('barrier')
      }
      return true
    })
    first.line('relayData', 1, start())
    await first.settle()
    expect(acks).toEqual([[1, 1]])
    failed = true
    first.line('relayData', 2, done())
    await first.settle()
    expect(acks).toEqual([[1, 1]])
    const next = attach(async () => true)
    next.line('relayData', 1, start())
    next.line('relayData', 2, done())
    await next.settle()
    expect(acks).toEqual([
      [1, 1],
      [2, undefined]
    ])
  })

  it('requires a durable journal before a turn end can advance the real output cursor', async () => {
    let durable = false
    const acks: [number, number | undefined][] = []
    const output = new RelayedProviderOutput({
      stdout: new Readable({ read() {} }),
      ackFloor: createCodexRelayAckFloor(),
      durable: async () => durable,
      ack: async (seq, keepFrom) => {
        acks.push([seq, keepFrom])
      }
    })
    output.restartAt(0)
    output.line('relayData', 1, start())
    output.line('relayData', 2, done())
    await output.settle()
    expect(acks).toEqual([])
    durable = true
    await output.settle()
    expect(acks).toEqual([[2, undefined]])
  })
})
