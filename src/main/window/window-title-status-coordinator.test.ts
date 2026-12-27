import { expect, it } from 'vitest'
import { DESKTOP_PRODUCT_NAME } from '../../shared/app-lifecycle/identity/app-identity'
import { MAIN_WINDOW_KEY } from '../../shared/window-ownership/window-claims'
import {
  formatFullWindowBaseTitle,
  formatWindowTitleWithStatus
} from './window-title-status-coordinator'

it('keeps the office identity for the main window on creation and status refresh', () => {
  const base = formatFullWindowBaseTitle(MAIN_WINDOW_KEY, 'Orca')
  expect(base).toBe(DESKTOP_PRODUCT_NAME)
  expect(formatFullWindowBaseTitle(MAIN_WINDOW_KEY)).toBe(base)
  expect(formatWindowTitleWithStatus(base, 'attention')).toBe(`● ${base}`)
  expect(formatWindowTitleWithStatus(base, 'working')).toBe(`◌ ${base}`)
  expect(formatWindowTitleWithStatus(base, 'idle')).toBe(base)
})

it('preserves a named workspace verbatim and hides internal window identifiers', () => {
  expect(formatFullWindowBaseTitle('second', '  晨练 · Orca  ')).toBe(
    `晨练 · Orca — ${DESKTOP_PRODUCT_NAME}`
  )
  for (const title of [null, undefined, '', '   ', 'second']) {
    expect(formatFullWindowBaseTitle('second', title)).toBe(DESKTOP_PRODUCT_NAME)
  }
})
