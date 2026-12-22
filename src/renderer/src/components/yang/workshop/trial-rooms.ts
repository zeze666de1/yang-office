import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Company } from '../company/roster'

export function trialRooms(groups: readonly BotGroup[]) {
  return groups.flatMap((room) => [
    { id: room.id, label: room.name, room, threadId: undefined },
    ...(room.threads ?? []).map((t) => ({
      id: t.id,
      label: `${room.name} / ${botGroupRoomLabel(room, t.id)}`,
      room,
      threadId: t.id
    }))
  ])
}

export function lendingRooms({ groups, directory }: Company, borrowerId?: string) {
  if (!borrowerId) {
    return []
  }
  const eligible = groups.filter((room) => {
    if (
      room.hostId !== 'local' ||
      room.remoteMembers?.length ||
      !room.members.some((m) => m.botId === borrowerId)
    ) {
      return false
    }
    const project = projectOf(directory, room)
    return !project.archivedAt && !isReleased(project, room, borrowerId)
  })
  return trialRooms(eligible).filter(
    ({ room, threadId }) =>
      !threadId ||
      room.threads?.find((t) => t.id === threadId)?.members.some((m) => m.botId === borrowerId)
  )
}

export function workerLabel(p: { name: string; department: string }) {
  return p.name.includes(p.department) ? p.name : `${p.name} · ${p.department}`
}
