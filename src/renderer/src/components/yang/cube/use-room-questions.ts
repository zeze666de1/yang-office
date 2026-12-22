import { useMemo } from 'react'
import { projectOf, isReleased } from '../../../../../shared/yang-company/directory'
import type { RoomSignal } from '../chat/room-signals'
import { useCompany } from '../company/roster'

export function useRoomQuestions(signals: readonly RoomSignal[]) {
  const { groups, bots, state, directory, problem, groupsLoaded } = useCompany()
  return useMemo(() => {
    if (state !== 'ready' || !groupsLoaded || problem) {
      return []
    }
    return signals
      .flatMap((signal) => {
        if (!signal.questions?.length) {
          return []
        }
        const group = groups.find((g) => g.id === signal.group && g.hostId === 'local')
        if (!group) {
          return []
        }
        const project = projectOf(directory, group)
        if (project.archivedAt) {
          return []
        }
        const room =
          signal.room === group.id ? group : group.threads?.find((t) => t.id === signal.room)
        if (!room) {
          return []
        }
        return signal.questions.filter(
          (q) =>
            bots.some((b) => b.id === q.botId && !b.paused) &&
            !isReleased(project, group, q.botId) &&
            room.members.some((m) => m.botId === q.botId && m.sessionId === q.sessionId)
        )
      })
      .sort((a, b) => b.at - a.at)
  }, [signals, groups, bots, state, directory, problem, groupsLoaded])
}
