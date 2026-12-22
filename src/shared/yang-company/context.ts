import type { BotGroup } from '../bots/bot-group'
import { cardOf, isReleased, projectOf, type Directory, type Member } from './directory'
import { leadForGroup, managerFor } from './dispatch'

export function projectContext(
  directory: Directory,
  group: BotGroup,
  bots: readonly (Member & { paused?: boolean; hostId?: string })[],
  threadId?: string
) {
  const room = threadId ? group.threads?.find((t) => t.id === threadId) : group
  if (group.hostId !== 'local' || !room) {
    return null
  }
  const local = new Map(bots.filter((b) => !b.hostId || b.hostId === 'local').map((b) => [b.id, b]))
  const team = room.members.flatMap((m) => {
    const bot = local.get(m.botId)
    return bot ? [bot] : []
  })
  const project = projectOf(directory, group)
  const seats = team.map((bot) => {
    const card = cardOf(directory, bot)
    return {
      botId: bot.id,
      sessionId: room.members.find((m) => m.botId === bot.id)!.sessionId,
      departmentId: card.departmentId,
      employment: card.employment,
      position: card.position,
      released: isReleased(project, group, bot.id),
      paused: !!bot.paused
    }
  })
  const available = (id: string | null | undefined) =>
    seats.find((s) => s.botId === id && !s.released && !s.paused)?.botId ?? null
  const canRoute =
    !project.archivedAt && !group.remoteMembers?.length && seats.length === room.members.length
  return {
    groupId: group.id,
    threadId,
    projectId: project.projectId,
    title: project.title || group.name,
    kind:
      project.kind ?? (directory.projects.some((p) => p.groupId === group.id) ? 'project' : 'chat'),
    archived: !!project.archivedAt,
    managerId: canRoute ? available(managerFor(directory, team)?.id) : null,
    leadId: canRoute ? available(leadForGroup(directory, team, project)) : null,
    nativeLeadId: group.replyMode.kind === 'bot' ? group.replyMode.botId : null,
    seats
  }
}
