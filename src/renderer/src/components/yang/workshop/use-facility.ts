import { useMemo } from 'react'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Place } from '../building/places'
import { usePicture } from '../building/use-picture'
import { useWorkshopSettings } from './preferences'
import { useWorkshopItems, type WorkshopItem } from './use-workshop'
import { activePin, retainedPicture, roomTool, workbenchPins } from './facility'

export function useFacility(
  place: Place,
  participants: readonly string[],
  projectId: string | undefined,
  gear: readonly WorkshopItem[],
  deliveries: readonly Delivery[]
) {
  const settings = useWorkshopSettings()
  const pins = useMemo(
    () => workbenchPins(place, participants, settings),
    [place, participants, settings]
  )
  const owner = pins[0]?.personId
  // In a tool room reuse the inventory if it already belongs to this person.
  const shared = !!owner && gear.some((item) => item.personId === owner && !item.report)
  const { company, items } = useWorkshopItems(
    owner,
    place.projectId ?? projectId,
    false,
    !!owner && !shared
  )
  const binding = useMemo(
    () => (owner ? activePin(pins, shared ? gear : items, owner) : undefined),
    [gear, items, pins, owner, shared]
  )
  const source = binding?.pin.projectId
  const destination = place.projectId ?? source ?? projectId
  const room = destination ? findBotGroupRoom(company.groups, destination) : undefined
  const project = room && projectOf(company.directory, room.group)
  const present =
    !!owner &&
    company.state === 'ready' &&
    !company.problem &&
    company.bots.some((b) => b.id === owner && !b.paused)
  const inRoom =
    !!owner &&
    room &&
    project &&
    !project.archivedAt &&
    room.group.members.some((m) => m.botId === owner) &&
    !isReleased(project, room.group, owner)
  const projectIdForTool = inRoom ? destination : undefined
  const visible = present && (!place.projectId || inRoom)
  const picture = usePicture(visible ? retainedPicture(binding?.pin, deliveries) : undefined)
  return useMemo(
    () => (visible && binding ? roomTool(binding, projectIdForTool, picture?.url) : undefined),
    [visible, binding, projectIdForTool, picture?.url]
  )
}
