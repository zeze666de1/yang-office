import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { PlayItem } from '../play'
import type { Place } from '../building/places'
import type { Setting } from './preferences'
import type { WorkshopItem } from './history'

export function workbenchPins(
  place: Pick<Place, 'departmentId' | 'projectId'>,
  participants: readonly string[],
  settings: readonly Setting[]
) {
  if (!place.departmentId && !place.projectId) {
    return []
  }
  // One physical display spot per row. The last tool put on the desk is on top.
  return settings.filter((s) => s.mode === 'pin' && participants.includes(s.personId)).toReversed()
}

export function retainedPicture(setting: Setting | undefined, rows: readonly Delivery[]) {
  const picture = setting?.picture
  if (!picture) {
    return undefined
  }
  return rows.find((row) => row.id === picture.id && (!picture.adopted || row.adopted != null))
}

export function usableTool(item: WorkshopItem, owner: string) {
  return (
    !item.retired &&
    !item.unavailable &&
    !item.needsOwner &&
    (item.kind !== '技能' || !item.candidates || item.candidates.includes(owner))
  )
}

export function activePin(
  pins: readonly Setting[],
  items: readonly WorkshopItem[],
  personId: string
) {
  for (const pin of pins) {
    if (pin.personId !== personId || pin.mode !== 'pin') {
      continue
    }
    const tool = items.find((item) => item.id === pin.id && item.station === pin.station)
    if (tool && usableTool(tool, personId)) {
      return { pin, tool }
    }
  }
  return undefined
}

export function roomTool(
  binding: NonNullable<ReturnType<typeof activePin>>,
  projectId?: string,
  image?: string
) {
  const { pin, tool } = binding
  const item: PlayItem = {
    id: `facility/${JSON.stringify([pin.personId, tool.id])}`,
    kind: 'tool',
    label: tool.title,
    image
  }
  return {
    item,
    station: tool.station,
    target: { itemId: tool.id, personId: pin.personId, projectId }
  }
}
