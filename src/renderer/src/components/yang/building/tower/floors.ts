import { badgeName } from '../../company/badges'
import type { Place } from '../places'
import { baseFloors, floorChoices } from '../../space/levels'
import type { Space } from '../../space/types'
import type { TowerView } from '../tower-state'

export const areas: Record<string, [string, string, string]> = {
  顶楼: ['T', '4F', '空中阁楼'],
  四楼: ['4', '4F', '空中阁楼'],
  三楼: ['3', '3F', '协作区'],
  二楼: ['2', '2F', '创作区'],
  一楼: ['1', '1F', '会客区'],
  地下: ['B', 'B1', '动力区'],
  项目: ['P', '1F', '项目现场']
}

export function floorsOf(
  places: Place[],
  tower: TowerView | undefined,
  term: string,
  selected: string,
  space?: Space
) {
  const sites = places.filter((p) => p.projectId)
  const lobby = places.find((p) => p.key === 'project' && !p.projectId)
  const street = lobby?.level ?? '一楼'
  const options = space ? floorChoices(space) : baseFloors
  const floors = options.flatMap(({ title: label, code }) => {
    if (!term && selected && selected !== label && !(label === street && selected === '项目')) {
      return []
    }
    const [prefix, , area] = Object.hasOwn(areas, label)
      ? areas[label]
      : [code.slice(0, -1), code, '扩建区']
    const rooms = places.filter((p) => !p.projectId && p.level === label)
    const doors = rooms.map((room, i) => ({
      room,
      number: prefix + String(i + 1).padStart(2, '0')
    }))
    if (label === street && sites.length) {
      const entrance = doors.findIndex((d) => d.room === lobby)
      if (entrance !== -1) {
        doors.push(...doors.splice(entrance, 1))
      }
      doors.push(
        ...sites.map((room, i) => ({ room, number: `P${String(i + 1).padStart(2, '0')}` }))
      )
    }
    const matches = doors.flatMap(({ room, number }) => {
      const view = tower?.rooms.get(room.id)
      if (term) {
        const searchable = [
          code,
          label,
          area,
          number,
          room.level,
          room.title,
          room.note,
          ...(view?.people.flatMap(({ person }) => [badgeName(person), person.department]) ?? [])
        ]
        if (!searchable.some((part) => part.toLowerCase().includes(term))) {
          return []
        }
      } else if (selected === '项目' && !room.projectId && room !== lobby) {
        return []
      }
      return [{ room, number, view }]
    })
    return matches.length || (!term && !doors.length && space?.floors.length)
      ? [{ label, code, area, doors: matches }]
      : []
  })
  return { floors, street, projects: sites.length, options }
}
