import type { Space, SpaceFloor } from './types'

export const baseFloors: SpaceFloor[] = [
  { id: '4F', title: '顶楼', code: '4F' },
  { id: '3F', title: '三楼', code: '3F' },
  { id: '2F', title: '二楼', code: '2F' },
  { id: '1F', title: '一楼', code: '1F' },
  { id: 'B1', title: '地下', code: 'B1' }
]

export function floorChoices(space: Space): SpaceFloor[] {
  if (!space.floors.length) {
    return baseFloors.slice()
  }
  return [...space.floors.toReversed(), { ...baseFloors[0], title: '四楼' }, ...baseFloors.slice(1)]
}
