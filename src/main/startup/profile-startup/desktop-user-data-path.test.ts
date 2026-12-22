import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { desktopUserDataPath } from './desktop-user-data-path'

it('keeps inherited Orca profiles out of desktop writes while preserving isolated overrides', () => {
  const home = resolve('fixture-home')
  const appData = join(home, 'AppData', 'Roaming')
  const dev = (override?: string) => desktopUserDataPath(true, appData, home, override)
  expect(desktopUserDataPath(false, appData, home, join(appData, 'Orca'))).toBe(
    join(appData, 'Yang Office')
  )
  expect(dev(join(home, '.orca', 'bots'))).toBe(join(appData, 'yang-office-dev'))
  expect(dev(join(appData, 'orca-dev'))).toBe(join(appData, 'yang-office-dev'))
  expect(dev(join(appData, 'orca-dev-wt', 'feature'))).toBe(
    join(appData, 'yang-office-dev-wt', 'feature')
  )
  const isolated = join(appData, 'orca-dev-sample')
  expect(dev(isolated)).toBe(isolated)
})
