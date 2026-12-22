import { useEffect, useReducer, useState } from 'react'
import { botGroupRoom, findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Company } from '../company/roster'
import type { Place } from '../building/places'
import { usePicture } from '../building/use-picture'
import { useWorkshopSettings } from './preferences'
import { useWorkshopItems, type WorkshopItem } from './use-workshop'
import { activePin, retainedPicture, roomTool, workbenchPins } from './facility'

function canWork(company: Company, roomId: string, owner: string) {
  const room = findBotGroupRoom(company.groups, roomId)
  if (!room) {
    return false
  }
  const project = projectOf(company.directory, room.group)
  return (
    !project.archivedAt &&
    !isReleased(project, room.group, owner) &&
    botGroupRoom(room.group, room.threadId).members.some((m) => m.botId === owner)
  )
}

export function useFacility(
  place: Place,
  participants: readonly string[],
  projectId: string | undefined,
  gear: readonly WorkshopItem[],
  deliveries: readonly Delivery[],
  company: Company
) {
  const settings = useWorkshopSettings()
  const pins = workbenchPins(place, participants, settings).filter(
    ({ personId }) =>
      company.state === 'ready' &&
      !company.problem &&
      company.bots.some((b) => b.id === personId && !b.paused) &&
      company.people.some((p) => p.id === personId && p.seated) &&
      (!place.projectId || canWork(company, place.projectId, personId))
  )
  // Row activity changes frequently. Only reset the search when its actual choices change.
  const [revision, reset] = useReducer((value: number) => value + 1, 0)
  const key = JSON.stringify([
    revision,
    place.id,
    projectId,
    pins.map((p) => {
      const bot = company.bots.find((b) => b.id === p.personId)
      return [p.personId, p.id, p.station, p.projectId, bot?.agent, bot?.skillProjects]
    })
  ])
  const [cursor, move] = useState<{ key: string; index: number }>()
  const index = cursor?.key === key ? cursor.index : 0
  const pin = pins[index]
  const owner = pin?.personId
  const next = pins.findIndex((p, i) => i > index && p.personId !== owner)
  const batch = pins.slice(index, next === -1 ? undefined : next)
  const found = owner && activePin(batch, gear, owner)
  const shared =
    found && (!found.tool.personId || found.tool.personId === owner) ? found : undefined
  const store = useWorkshopItems(
    owner,
    place.projectId ?? projectId,
    false,
    !!owner && !shared,
    reset
  )
  const pending =
    store.loading ||
    (batch.some((p) => p.station === 'wiring') && store.checkingTools) ||
    (batch.some((p) => p.station === 'discovery') &&
      store.main &&
      !store.news.data &&
      !store.newsProblem)
  const binding =
    shared ??
    (owner && store.bot?.id === owner && !pending
      ? activePin(batch, store.items, owner)
      : undefined)
  // Discard a previous room's cursor before commit, even when switching back immediately.
  if (cursor && cursor.key !== key) {
    move(undefined)
  }
  // Each owner needs a separate inventory read. Never recurse through these reads in render.
  useEffect(() => {
    if (!pending && !binding && next > index) {
      move({ key, index: next })
    }
  }, [pending, binding, next, index, key])
  const destination = place.projectId ?? binding?.pin.projectId ?? projectId
  const target =
    destination && owner && canWork(company, destination, owner) ? destination : undefined
  const picture = usePicture(retainedPicture(binding?.pin, deliveries))
  return binding ? roomTool(binding, target, picture?.url) : undefined
}
