import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { useBotConnectorInventory } from '@/components/bots/bot-connector-entries'
import { useBotTools } from '@/components/bots/bot-tool-checks'
import { readMcpServerList, type McpServerList } from '@/runtime/mcp-servers/mcp-servers-client'
import { onMcpServersChanged } from '@/lib/mcp-servers-changed-window-event'
import {
  INSTALLED_AGENT_SKILLS_CHANGED_EVENT,
  INSTALLED_AGENT_SKILLS_REFRESHED_EVENT
} from '@/hooks/skills/discovery/installed-agent-skills-change-event'
import { botTarget, callBotRpc, ownBotHost } from '@/lib/bot-hosts'
import { discoverSkillsForRuntimeTarget } from '@/runtime/skills/configuration/runtime-skills-client'
import type { Bot } from '../../../../../shared/bot-types'
import { useTrialDetails } from './use-trial-details'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { SkillDiscoveryResult } from '../../../../../shared/skills/discovery/skills'
import type { PluginHostListEntry } from '../../../../../shared/plugins/plugin-list-entry'
import { useCompany } from '../company/roster'
import { headOffice } from './head-office'
import { refreshGrowth, useGrowthSource } from '../growth/use-growth'
import { discoveries, roomRows, withHistory } from './history'
import { gear, kits, wiring, type Personal } from './inventory'
import { staffSuggestions } from './remarks'

export type { WorkshopStation } from './preferences'
export type { WorkshopItem } from './history'

export { headOffice }

type Catalog = {
  scope: string
  scan?: SkillDiscoveryResult
  personal?: Personal
  servers?: McpServerList
  problems: string[]
}

function useCatalog(bot: Bot | null, enabled: boolean, onRefresh?: () => void) {
  const [inventory, setInventory] = useState<Catalog>()
  const [plugins, setPlugins] = useState<PluginHostListEntry[] | null>()
  const [rev, setRev] = useState(0)
  const refresh = useCallback(() => {
    setRev((v) => v + 1)
    onRefresh?.()
  }, [onRefresh])
  const projects = JSON.stringify(bot?.skillProjects ?? [])
  const workspace = bot?.folderWorkspaceId
  const hostId = bot?.hostId ?? ownBotHost().hostId
  const botId = bot?.id
  const scope = JSON.stringify([hostId, workspace, botId, bot?.agent, projects, rev])

  useEffect(() => {
    if (!enabled) {
      return
    }
    let current = true
    const host = { hostId }
    const target = botTarget(host)
    const controller = new AbortController()
    void Promise.allSettled([
      discoverSkillsForRuntimeTarget(target, {
        ...(workspace ? { worktreeId: folderWorkspaceKey(workspace) } : {}),
        refresh: rev > 0
      }),
      botId
        ? callBotRpc<Personal>(
            host,
            'bots.skillProjects.scan',
            { botId, repoIds: JSON.parse(projects) },
            { signal: controller.signal, abortableLocal: true }
          )
        : undefined,
      readMcpServerList(target)
    ]).then(([skills, personal, servers]) => {
      if (!current) {
        return
      }
      const problems: string[] = []
      if (skills.status === 'rejected') {
        problems.push('技能目录暂时打不开。')
      }
      if (personal.status === 'rejected') {
        problems.push('个人技能尚未读全。')
      }
      if (servers.status === 'rejected') {
        problems.push('主机服务列表没有读全。')
      }
      const view = personal.status === 'fulfilled' ? personal.value : undefined
      if (view && !view.own) {
        problems.push('主机未返回个人目录。')
      }
      for (const source of view?.projects ?? []) {
        if (source.status !== 'local') {
          problems.push(
            `${source.name}${source.status === 'missing' ? ' 已不在项目列表。' : ' 在另一台主机，暂不能加载。'}`
          )
        }
      }
      setInventory({
        scope,
        scan: skills.status === 'fulfilled' ? skills.value : undefined,
        personal: view,
        servers: servers.status === 'fulfilled' ? servers.value : undefined,
        problems
      })
    })
    return () => {
      current = false
      controller.abort()
    }
  }, [scope, hostId, workspace, botId, projects, rev, enabled])

  useEffect(() => {
    if (!enabled) {
      return
    }
    const request = { latest: 0 }
    const read = () => {
      request.latest += 1
      const id = request.latest
      if (!window.api?.plugins?.list) {
        setPlugins(null)
        return
      }
      void window.api.plugins
        .list()
        .then((rows) => {
          if (id === request.latest) {
            setPlugins(rows)
          }
        })
        .catch(() => {
          if (id === request.latest) {
            setPlugins(null)
          }
        })
    }
    read()
    const off = window.api?.plugins?.onChanged?.(() => {
      read()
      onRefresh?.()
    })
    const stop = onMcpServersChanged(refresh, hostId)
    window.addEventListener(INSTALLED_AGENT_SKILLS_CHANGED_EVENT, refresh)
    window.addEventListener(INSTALLED_AGENT_SKILLS_REFRESHED_EVENT, refresh)
    return () => {
      request.latest += 1
      off?.()
      stop()
      window.removeEventListener(INSTALLED_AGENT_SKILLS_CHANGED_EVENT, refresh)
      window.removeEventListener(INSTALLED_AGENT_SKILLS_REFRESHED_EVENT, refresh)
    }
  }, [refresh, rev, hostId, enabled, onRefresh])
  return { catalog: inventory?.scope === scope ? inventory : undefined, plugins, refresh }
}

export function useWorkshopItems(
  personId?: string,
  projectId?: string,
  full = false,
  enabled = true,
  onRefresh?: () => void
) {
  const company = useCompany()
  const { bots, people, groups, state } = company
  const eligible = useMemo(
    () => bots.filter((b) => people.some((p) => p.id === b.id && p.seated)),
    [bots, people]
  )
  const bot = !enabled
    ? null
    : ((personId
        ? eligible.find((b) => b.id === personId)
        : (eligible.find((b) => !b.paused) ?? eligible[0])) ?? null)
  const main = enabled ? headOffice(company) : undefined
  const requested = enabled && projectId ? findBotGroupRoom(groups, projectId) : null
  const room = projectId ? requested?.group : main
  const threadId = requested?.threadId
  const activeRoom = threadId ?? room?.id
  const extra = activeRoom === main?.id ? undefined : room
  const [newsProblem, setNewsProblem] = useState<string | null>(null)
  const [roomProblem, setRoomProblem] = useState<string | null>(null)
  const news = useBotGroupTranscript(main, undefined, !!main, setNewsProblem)
  const selected = useBotGroupTranscript(extra, threadId, !!extra, setRoomProblem)
  const channel = extra ? selected : news
  const { catalog, plugins, refresh } = useCatalog(bot, enabled, onRefresh)
  const connectors = useBotConnectorInventory(bot, 'finished')
  const { view } = useBotTools(bot, 'finished')
  const growth = useGrowthSource()
  const rows = useMemo(() => {
    const head = roomRows(news.data, main?.id)
    return extra ? [...roomRows(selected.data, activeRoom), ...head] : head
  }, [news.data, selected.data, main?.id, extra, activeRoom])
  const [revision, reloadDetails] = useState(0)
  const details = useTrialDetails(rows, bot, full && enabled, revision)
  const items = useMemo(() => {
    if (!enabled) {
      return []
    }
    const engineers = new Set(
      people.filter((p) => p.profile.departmentId === 'eng').map((p) => p.id)
    )
    const reports = discoveries(
      rows.filter((r) => r.room === main?.id),
      engineers
    )
    const entries = [
      ...reports,
      ...gear(catalog?.scan, catalog?.personal, eligible, bot ?? undefined),
      ...kits(plugins ?? []),
      ...wiring(bot, connectors.entries, view, catalog?.servers ?? null)
    ]
    const enriched = full ? staffSuggestions(entries, rows, bot?.id) : entries
    const linked = withHistory(enriched, rows, growth.rows ?? [], details.items, bot?.id)
    return !catalog || plugins === undefined || view.status === 'loading'
      ? linked.filter((entry) => !entry.retired)
      : linked
  }, [
    people,
    main?.id,
    rows,
    catalog,
    eligible,
    bot,
    plugins,
    connectors.entries,
    view,
    enabled,
    full,
    growth.rows,
    details.items
  ])
  const problems = [
    company.problem,
    state !== 'ready' && state !== 'loading' && '员工主机未就绪。',
    ...(catalog?.problems ?? []),
    plugins === null && '暂时读不到插件。',
    view.status === 'error' && '个人服务没有读全。',
    newsProblem && '暂未核实总办群的最新消息。',
    extra && roomProblem && '项目群最新回执待核。',
    growth.problem,
    details.incomplete && '部分试用记录未返回调用明细。'
  ].filter(Boolean)
  return {
    items,
    checkingTools: view.status === 'loading',
    loading: enabled && (!catalog || plugins === undefined || state === 'loading'),
    company,
    bot,
    main,
    room,
    threadId,
    news,
    channel,
    problems,
    unresolved: connectors.unresolved,
    newsProblem,
    revision,
    deliveries: growth.rows,
    rows,
    refresh: () => {
      reloadDetails((version) => version + 1)
      refresh()
      news.refresh()
      if (extra) {
        selected.refresh()
      }
      refreshGrowth()
    }
  }
}
export type Workshop = ReturnType<typeof useWorkshopItems>
