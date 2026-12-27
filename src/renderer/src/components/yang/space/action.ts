import { findBotGroupRoom, botGroupRoom } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Company } from '../company/roster'
import { activePin, usableTool } from '../workshop/facility'
import type { Setting } from '../workshop/preferences'
import type { WorkshopItem } from '../workshop/use-workshop'
import { chair } from './geometry'
import type { Piece, SpaceLayout } from './types'

export function displayTool(
  items: readonly WorkshopItem[],
  station: Setting['station'],
  personId?: string
) {
  const tools = items.filter(
    (item) =>
      item.station === station &&
      (!item.personId || item.personId === personId) &&
      usableTool(item, personId ?? '')
  )
  return (
    (station === 'discovery' ? tools.find((item) => item.report) : undefined) ??
    tools.find((item) => item.adopted) ??
    tools.find((item) => item.called) ??
    tools[0]
  )
}

function available(company: Company, id: string, projectId?: string) {
  if (
    company.state !== 'ready' ||
    company.problem ||
    !company.bots.some((bot) => bot.id === id && !bot.paused) ||
    !company.people.some((person) => person.id === id && person.seated)
  ) {
    return false
  }
  if (!projectId) {
    return true
  }
  const channel = findBotGroupRoom(company.groups, projectId)
  if (!channel) {
    return false
  }
  const { group, threadId } = channel
  const project = projectOf(company.directory, group)
  return (
    !project.archivedAt &&
    !isReleased(project, group, id) &&
    botGroupRoom(group, threadId).members.some((m) => m.botId === id)
  )
}

// Resolve at arrival. Opening a workshop only selects a tool. It never runs it.
export function pieceAction(
  space: SpaceLayout,
  instanceId: string,
  seats: ReadonlyMap<string, Piece>,
  company: Company,
  pins: readonly Setting[],
  site?: string,
  items?: readonly WorkshopItem[]
) {
  const piece = space.plan.pieces.find((p) => p.instanceId === instanceId)
  if (!piece) {
    return
  }
  const deskId = piece.parentId ?? instanceId
  const tool = piece.tool ?? space.plan.pieces.find((p) => p.instanceId === deskId)?.tool
  if (tool) {
    const { station, itemId, personId } = tool
    const owner = [...seats].find(([, seat]) => seat.parentId === deskId)
    const seated = space.plan.pieces.some((p) => p.parentId === deskId && chair(p))
    if (
      (seated && owner?.[0] !== personId) ||
      (site && tool.projectId && site !== tool.projectId)
    ) {
      return
    }
    const projectId = site ?? tool.projectId
    const pin = pins.find(
      (p) =>
        p.mode === 'pin' &&
        p.personId === personId &&
        p.id === itemId &&
        p.station === station &&
        p.projectId === tool.projectId
    )
    if (!pin || !available(company, personId, projectId)) {
      return
    }
    // A saved link identifies the item to inspect. Only the owner's live catalog authorizes opening.
    if (items) {
      const binding = activePin([pin], items, personId)
      if (!binding || (binding.tool.personId && binding.tool.personId !== personId)) {
        return
      }
    }
    return { kind: 'tool', station, target: { itemId, personId, projectId } } as const
  }
  const anchor = space.anchors.get(instanceId)
  if (anchor) {
    return { kind: 'original', anchor } as const
  }
  for (const [id, chair] of seats) {
    const matches = chair.instanceId === instanceId || chair.parentId === deskId
    if (matches && available(company, id, site)) {
      if (site) {
        return { kind: 'project', id, projectId: site } as const
      }
      return { kind: 'person', id } as const
    }
  }
  return undefined
}
