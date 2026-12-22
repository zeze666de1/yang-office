import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { getDefaultUserDataPath } from './metadata'

it('keeps inherited CLI overrides out of the upstream home through a junction', () => {
  const home = mkdtempSync(join(tmpdir(), 'yang-cli-profile-'))
  try {
    const appData = join(home, 'Roaming')
    const original = join(home, '.orca')
    const alias = join(home, 'moved')
    mkdirSync(original)
    symlinkSync(original, alias, process.platform === 'win32' ? 'junction' : 'dir')
    const profile = (path: string) =>
      getDefaultUserDataPath('win32', home, { APPDATA: appData, ORCA_USER_DATA_PATH: path })
    expect(profile(join(alias, 'bots'))).toBe(join(appData, 'Yang Office'))
    const separate = join(home, 'offline')
    expect(profile(separate)).toBe(separate)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
