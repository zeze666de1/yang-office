import { findBotGroupRoom, botGroupRoom, type BotGroup } from '../bots/bot-group'
import { projectOf, isReleased, type Directory } from '../yang-company/directory'
import type { KnowledgeTarget } from './index'

// Counter passes a room id. A topic owns its preferences but shares the parent group's grants.
export function knowledgeRoom(
  groups: readonly BotGroup[],
  directory: Directory,
  target: KnowledgeTarget
): KnowledgeTarget | null {
  const found = findBotGroupRoom(groups, target.projectId)
  if (!found || (found.threadId && target.taskId && found.threadId !== target.taskId)) {
    return null
  }
  const { group, threadId } = found
  const { personId } = target
  const taskId = threadId ?? target.taskId
  const topic = taskId ? findBotGroupRoom(groups, taskId) : null
  if (
    group.hostId !== 'local' ||
    group.remoteMembers?.length ||
    (taskId && (!topic || topic.group !== group || !topic.threadId))
  ) {
    return null
  }
  const room = botGroupRoom(group, topic?.threadId)
  const project = projectOf(directory, group)
  if (
    !room.members.some((m) => m.botId === personId) ||
    isReleased(project, group, personId) ||
    isReleased(project, room, personId)
  ) {
    return null
  }
  return { personId, projectId: group.id, taskId }
}
