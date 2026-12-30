import { describe, expect, it } from 'vitest'
import { providerStartEvidence, ProviderStartTrace } from './provider-start-stage'

describe('provider startup trace evidence', () => {
  it('distinguishes helper errors from the direct spawn and never copies the command', () => {
    const secret = 'private-fixture'
    const cause = Object.assign(new Error(secret), {
      syscall: `spawn ${secret}`,
      code: 'EPERM',
      errno: -4048,
      path: secret,
      spawnargs: [secret],
      env: { SECRET: secret }
    })
    const trace = new ProviderStartTrace()
    const before = new Error('outer', { cause })
    trace.failed(before)
    expect(providerStartEvidence(before)).toMatchObject({
      providerStage: 'before-connect',
      providerSpawnSyscall: true,
      providerOsCode: 'EPERM'
    })
    trace.enter('connect')
    trace.failed(cause)
    const wrapped = new AggregateError(
      [new Error('cleanup'), new Error('outer', { cause })],
      'cleanup failed'
    )
    const evidence = providerStartEvidence(wrapped)
    expect(evidence).toMatchObject({
      providerStage: 'spawn',
      providerSpawnSyscall: true,
      providerOsCode: 'EPERM',
      providerErrno: -4048
    })
    expect(JSON.stringify(evidence)).not.toContain(secret)
    expect(wrapped.errors[1].cause).toBe(cause)
    expect(Object.keys(cause)).toEqual(['syscall', 'code', 'errno', 'path', 'spawnargs', 'env'])
  })

  it('does not infer a failed spawn from the message or copy an arbitrary code', () => {
    const trace = new ProviderStartTrace('connect')
    const error = Object.assign(new Error('spawn EPERM'), { code: 'sensitive' })
    trace.failed(error)
    const evidence = providerStartEvidence(error)
    expect(evidence?.providerStage).toBe('connect')
    expect(evidence?.providerOsCode).toBeUndefined()
    expect(evidence?.providerSpawnSyscall).toBeUndefined()
    expect(providerStartEvidence(new Error('spawn EPERM'))).toBeUndefined()
  })

  it('keeps concurrent acquisition, identity and initialization failures apart', () => {
    const errors = ['identity', 'initialize', 'await-spawn'].map(() => new Error('failed'))
    const a = new ProviderStartTrace()
    const b = new ProviderStartTrace('initialize')
    a.enter('identity')
    b.failed(errors[1])
    a.failed(errors[0])
    new ProviderStartTrace('await-spawn').failed(errors[2])
    expect(errors.map((e) => providerStartEvidence(e)?.providerStage)).toEqual([
      'identity',
      'initialize',
      'await-spawn'
    ])
  })

  it('cannot throw while recording a malformed error', () => {
    const bad = Object.defineProperty(new Error('failed'), 'syscall', {
      get() {
        throw new Error('no access')
      }
    })
    const trace = new ProviderStartTrace('connect')
    expect(() => trace.failed(bad)).not.toThrow()
    expect(providerStartEvidence(bad)).toBeUndefined()
    expect(providerStartEvidence(null)).toBeUndefined()
  })
})
