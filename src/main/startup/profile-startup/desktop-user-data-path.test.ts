import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  resolveDesktopProfile,
  SERVE_USER_DATA_PATH_ENV
} from '../../../shared/remote-runtime/serve-supervisor/serve-user-data-path'
import { checkedStartupUserDataPath } from '../serve-launch/serve-user-data-path-guard'
import { desktopUserDataPath } from './desktop-user-data-path'

it('keeps inherited Orca profiles out of desktop writes while preserving isolated overrides', () => {
  const home = resolve('fixture-home')
  const appData = join(home, 'AppData', 'Roaming')
  const dev = (override?: string) => desktopUserDataPath(true, appData, home, override)
  expect(desktopUserDataPath(false, appData, home, join(appData, 'Orca'))).toBe(
    join(appData, 'Yang Office')
  )
  expect(dev(join(home, '.orca', 'bots'))).toBe(join(appData, 'yang-office-dev'))
  expect(dev(join(home, '.orca-1234abcd'))).toBe(join(appData, 'yang-office-dev'))
  expect(dev(join(appData, 'orca-dev'))).toBe(join(appData, 'yang-office-dev'))
  expect(dev(join(appData, 'orca-dev-wt', 'feature'))).toBe(
    join(appData, 'yang-office-dev-wt', 'feature')
  )
  const isolated = join(appData, 'orca-dev-sample')
  expect(dev(isolated)).toBe(isolated)
})

const scratch: string[] = []
afterEach(() => {
  for (const folder of scratch.splice(0)) {
    rmSync(folder, { recursive: true, force: true })
  }
})

function redirectedProfile() {
  const home = mkdtempSync(join(tmpdir(), 'yang-profile-path-'))
  scratch.push(home)
  const appData = join(home, 'Roaming')
  const moved = join(home, 'other-drive')
  const upstream = join(moved, 'Orca')
  const alias = join(home, 'alias')
  const fallback = join(appData, 'Yang Office')
  const link = process.platform === 'win32' ? 'junction' : 'dir'
  mkdirSync(upstream, { recursive: true })
  symlinkSync(moved, appData, link)
  symlinkSync(upstream, alias, link)
  return { home, appData, fallback, moved, upstream, alias, link } as const
}

it('protects the moved Orca profile and future descendants in desktop and recovery', () => {
  const { home, appData, fallback, alias, upstream } = redirectedProfile()
  for (const userDataPath of [alias, join(alias, 'new'), upstream]) {
    expect(
      checkedStartupUserDataPath({
        appData,
        home,
        fallback,
        userDataPath,
        isServeMode: false,
        env: {}
      })
    ).toBe(fallback)
  }
  expect(resolveDesktopProfile({ requested: alias, appData, home })).toBeNull()
  const machine = join(home, '.orca-1a2b3c4d')
  mkdirSync(machine)
  expect(resolveDesktopProfile({ requested: machine, appData, home })).toBeNull()
  expect(() => resolveDesktopProfile({ requested: join(home, 'missing'), appData, home })).toThrow()
  expect(() =>
    checkedStartupUserDataPath({
      home,
      appData,
      fallback,
      userDataPath: alias,
      isServeMode: true,
      env: { [SERVE_USER_DATA_PATH_ENV]: upstream }
    })
  ).toThrow('refusing to start')
})

it('preserves independently redirected profiles and refuses a default pointing into the original home', () => {
  const { appData, home, fallback, moved, link } = redirectedProfile()
  const separate = join(appData, 'portable')
  mkdirSync(separate)
  const env = { [SERVE_USER_DATA_PATH_ENV]: join(moved, 'portable') }
  expect(
    checkedStartupUserDataPath({
      appData,
      home,
      fallback,
      userDataPath: separate,
      isServeMode: true,
      env
    })
  ).toBe(separate)
  expect(env[SERVE_USER_DATA_PATH_ENV]).toBeUndefined()
  expect(resolveDesktopProfile({ requested: separate, appData, home })?.path).toBe(
    realpathSync.native(separate)
  )
  const original = join(home, '.orca')
  mkdirSync(original)
  symlinkSync(original, fallback, link)
  expect(() =>
    checkedStartupUserDataPath({
      appData,
      home,
      fallback,
      userDataPath: fallback,
      isServeMode: false,
      env: {}
    })
  ).toThrow('Orca profile')
})
