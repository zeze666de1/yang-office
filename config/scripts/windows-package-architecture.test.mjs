import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  applyWindowsInstallerArchiveFilter,
  getWindowsInstallerArtifactName
} = require('../windows-package-architecture.cjs')

function loadBuilderConfigWithEnv(overrides) {
  const configPath = require.resolve('../electron-builder.config.cjs')
  const saved = new Map()
  for (const key of [
    'ORCA_WIN_HOURLY',
    'ORCA_WIN_ADHOC',
    'ORCA_HOURLY_BUILD_VERSION',
    'ORCA_ADHOC_BUILD_VERSION',
    'ORCA_WINDOWS_ARM64_BUILD'
  ]) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(overrides)) {
    process.env[key] = value
  }
  delete require.cache[configPath]
  try {
    return require(configPath)
  } finally {
    delete require.cache[configPath]
    for (const [key, value] of saved.entries()) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

describe('Windows package architecture', () => {
  it('gives native ARM64 installers a distinct name', () => {
    expect(getWindowsInstallerArtifactName({ ORCA_WINDOWS_ARM64_BUILD: '1' })).toBe(
      'yang-office-${version}-arm64-setup.${ext}'
    )
    expect(getWindowsInstallerArtifactName({})).toBe('yang-office-${version}-x64-setup.${ext}')
  })

  it('keeps arm64 binaries decodable by the NSIS installer extractor on x64 and arm64 builds', () => {
    const arm64Env = { ORCA_WINDOWS_ARM64_BUILD: '1' }
    applyWindowsInstallerArchiveFilter(arm64Env)
    expect(arm64Env.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ2')

    const x64Env = {}
    applyWindowsInstallerArchiveFilter(x64Env)
    expect(x64Env.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ2')

    const customEnv = { ELECTRON_BUILDER_7Z_FILTER: 'BCJ' }
    applyWindowsInstallerArchiveFilter(customEnv)
    expect(customEnv.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ')
  })

  it('keeps Windows packages isolated even with upstream release variables set', () => {
    for (const env of [
      { ORCA_WINDOWS_ARM64_BUILD: '1' },
      { ORCA_WIN_HOURLY: '1', ORCA_HOURLY_BUILD_VERSION: '1.4.306-hourly.202612110100' },
      { ORCA_WIN_ADHOC: '1', ORCA_ADHOC_BUILD_VERSION: '1.4.306-adhoc.20261211010000' }
    ]) {
      const config = loadBuilderConfigWithEnv(env)
      expect(config.publish).toBeNull()
      expect(config.win.signtoolOptions.publisherName).toBeUndefined()
      expect(config.win.verifyUpdateCodeSignature).not.toBe(false)
      expect(config.extraMetadata).toEqual({ orcaSigningProvider: 'unsigned' })
      expect(config.appId).toBe('com.yanggroup.office')
      expect(config.win.executableName).toBe('Yang Office')
      expect(config.protocols.flatMap((entry) => entry.schemes)).toEqual(['yang-office'])
    }
  })
})
