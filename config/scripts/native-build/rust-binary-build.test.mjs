import { resolve } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { orcaSidecarFingerprint } from './build-orca-sidecar.mjs'
import { orcaTerminalHostFingerprint } from './build-orca-terminal-host.mjs'

const root = resolve(import.meta.dirname, '../../..')

afterEach(() => {
  vi.unstubAllEnvs()
})

it('separates Windows distribution binaries from ordinary cached Rust helpers', () => {
  for (const fingerprint of [orcaSidecarFingerprint, orcaTerminalHostFingerprint]) {
    vi.stubEnv('YANG_OFFICE_WINDOWS_DISTRIBUTION', undefined)
    vi.stubEnv('CARGO_HOME', resolve(root, 'cargo home'))
    const ordinary = fingerprint(root, 'win32', 'x64')
    const linux = fingerprint(root, 'linux', 'x64')
    vi.stubEnv('YANG_OFFICE_WINDOWS_DISTRIBUTION', '1')
    const distribution = fingerprint(root, 'win32', 'x64')
    expect(distribution).not.toBe(ordinary)
    expect(fingerprint(root, 'linux', 'x64')).toBe(linux)
    vi.stubEnv('CARGO_HOME', resolve(root, 'alternate cargo home'))
    expect(fingerprint(root, 'win32', 'x64')).not.toBe(distribution)
    vi.stubEnv('YANG_OFFICE_WINDOWS_DISTRIBUTION', '0')
    expect(fingerprint(root, 'win32', 'x64')).toBe(ordinary)
  }
})
