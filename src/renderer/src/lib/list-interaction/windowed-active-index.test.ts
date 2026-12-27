import { defaultRangeExtractor } from '@tanstack/react-virtual'
import { expect, it } from 'vitest'
import { rangeWithActiveIndex } from './use-windowed-command-virtualizer'

const range = { count: 10_000, startIndex: 500, endIndex: 510, overscan: 2 }

it('keeps just one distant option or reply before or after the visible window', () => {
  const visible = defaultRangeExtractor(range)
  expect(rangeWithActiveIndex(range, 7)).toEqual([7, ...visible])
  expect(rangeWithActiveIndex(range, 9999)).toEqual([...visible, 9999])
})

it('preserves overscan, does not duplicate visible rows and ignores absent targets', () => {
  for (const index of [-1, 498, 502, 512, 10_000]) {
    expect(rangeWithActiveIndex(range, index)).toEqual(defaultRangeExtractor(range))
  }
})
