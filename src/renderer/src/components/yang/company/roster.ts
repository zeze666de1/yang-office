import { useMemo, useSyncExternalStore } from 'react'
import { useBotHomeWorkspaces, useHostBots, subscribeToBotCatalog } from '@/lib/bot-catalog'
import {
  readBotHostState,
  readBotHostListed,
  readBotHostListFailed,
  readBotItemsNeedingOwner
} from '@/lib/bot-catalog-snapshot'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { watchBotGroups } from '@/lib/bot-group-list'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { useBotHomeWorkers } from '@/components/bots/use-bot-sidebar-arrangement'
import { getHostKeyedBotSidebarEntries } from '@/components/bots/bot-sidebar-entry-keys'
import { LOCAL_EXECUTION_HOST_ID as local } from '../../../../../shared/execution-host/execution-host'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { botGroupActivity } from '../../../../../shared/bots/bot-group-status'
import { rollUpBotStatus } from '../../../../../shared/bots/bot-sidebar-workspaces'
import { officeRoster } from '../../../../../shared/yang-company/directory'
import { rosterBadges } from './badges'
import { useDirectory } from './directory-store'

const noGroups: readonly BotGroup[] = []
const localGroups = () => readBotGroupsOnHost(local)
const catalogState = () =>
  readBotHostListFailed(local)
    ? 'failed'
    : !readBotHostListed(local)
      ? 'loading'
      : readBotHostState(local) === 'live'
        ? 'ready'
        : 'offline'

export function useCompany() {
  const bots = useHostBots(local)
  const state = useSyncExternalStore(subscribeToBotCatalog, catalogState)
  const listed = useSyncExternalStore(watchBotGroups, localGroups)
  const groups = listed ?? noGroups
  const { directory, problem } = useDirectory()
  const people = useMemo(
    () => rosterBadges(officeRoster(directory, bots, groups)),
    [directory, bots, groups]
  )
  return { bots, groups, groupsLoaded: listed !== undefined, state, people, directory, problem }
}

export type Company = ReturnType<typeof useCompany>
export type Person = Company['people'][number]
export type OfficePerson = {
  id: string
  name: string
  badgeNumber?: number
  department: string
  departmentId?: string | null
  employment?: Person['profile']['employment']
  position?: Person['profile']['position']
  projectIds?: string[]
  status?: string
  bubble?: string
  followUpId?: string
}

export function useOfficePeople(
  questions: readonly { botId: string; id: string }[]
): OfficePerson[] {
  const { bots, groups, state, people } = useCompany()
  const workspaces = useBotHomeWorkspaces(bots, noGroups)
  const homes = useMemo(
    () =>
      getHostKeyedBotSidebarEntries(bots, noGroups, workspaces).flatMap((entry) =>
        entry.kind === 'bot' ? [{ home: entry.home, bot: entry.bot }] : []
      ),
    [bots, workspaces]
  )
  const activity = useBotHomeWorkers(homes)
  const counts = useSyncExternalStore(subscribeToBotCatalog, () =>
    bots.map((b) => readBotItemsNeedingOwner(b) ?? 0).join(',')
  )
  const seats = useMemo(() => {
    const byBot = new Map<string, BotGroup['members']>()
    for (const group of groups) {
      for (const room of [group, ...(group.threads ?? [])]) {
        for (const member of room.members) {
          const rows = byBot.get(member.botId) ?? []
          rows.push(member)
          byBot.set(member.botId, rows)
        }
      }
    }
    return bots.map((b) => ({ members: byBot.get(b.id) ?? [] }))
  }, [bots, groups])
  const groupMarks = useAppStoreFields(['agentStatusByPaneKey', 'agentStatusEpoch'], (s) =>
    seats
      .map(
        (seat) =>
          botGroupActivity(
            seat,
            s.agentStatusByPaneKey,
            getAgentStatusEpochNow(s.agentStatusEpoch)
          ) ?? ''
      )
      .join(',')
  )
  return useMemo(() => {
    const homeStates = new Map(homes.map(({ bot }, i) => [bot.id, activity[i]]))
    const marks = groupMarks.split(',')
    const needs = counts.split(',')
    return people.flatMap((person, i) => {
      const { id, name, badgeNumber, department, seated, profile, projectIds } = person
      const bot = bots[i]
      const home = homeStates.get(id)
      const mark = marks[i]
      const workers = home?.workerStatuses ?? []
      const activityStatus = rollUpBotStatus(
        home?.own ?? 'inactive',
        mark === 'working' || mark === 'monitoring' ? workers.concat(mark) : workers
      )
      const status =
        state !== 'ready'
          ? 'unknown'
          : bot.paused
            ? 'paused'
            : mark === 'permission'
              ? 'unconfirmed'
              : activityStatus === 'inactive'
                ? undefined
                : activityStatus
      const count = Number(needs[i])
      const bubble = state === 'ready' && count > 0 ? `${count} 件待答` : undefined
      // Keep group reply drafts distinct from native prompts. Only the card ID goes on the map.
      const followUpId = questions.find((q) => q.botId === id)?.id
      if (
        !seated &&
        !bubble &&
        !followUpId &&
        !mark &&
        !['permission', 'working', 'monitoring', 'unconfirmed', 'failed'].includes(status ?? '')
      ) {
        return []
      }
      const { departmentId, employment, position } = profile
      return [
        {
          id,
          name,
          badgeNumber,
          department,
          status,
          bubble,
          followUpId,
          departmentId,
          employment,
          position,
          projectIds
        }
      ]
    })
  }, [activity, bots, counts, groupMarks, homes, people, questions, state])
}
