import type { PlayItem } from './types'

// The sunlit ledge behind the desk is already outside the walkable floor.
export const ridingCollection = {
  id: 'collection/roadster',
  label: '骑行收藏',
  kind: 'tool',
  zone: [65.8, 9.6, 13.4, 15.8],
  stand: [67, 49.5]
} as const satisfies PlayItem
