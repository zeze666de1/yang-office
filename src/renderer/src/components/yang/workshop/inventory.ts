import type { Bot } from '../../../../../shared/bot-types'
import type {
  BotOwnSkillsView,
  BotSkillProjectView
} from '../../../../../shared/bots/bot-skill-projects'
import { BOT_AGENTS_LISTING_LINKED_SKILLS } from '../../../../../shared/bots/bot-skill-projects'
import type { BotToolsView } from '@/components/bots/bot-tool-checks'
import type { BotConnectorEntry } from '@/components/bots/bot-connector-entries'
import type { McpServerList } from '@/runtime/mcp-servers/mcp-servers-client'
import { botConnectorTitleLine } from '../../../../../shared/bots/bot-connector-titles'
import {
  isMcpServerOnInWorkspace,
  normalizeMcpAgentId
} from '../../../../../shared/mcp-servers/mcp-servers'
import type { SkillDiscoveryResult } from '../../../../../shared/skills/discovery/skills'
import { isNativeChatSkillForAgent } from '../../../../../shared/native-chat/input/commands/native-chat-skill-visibility'
import type { PluginHostListEntry } from '../../../../../shared/plugins/plugin-list-entry'
import { parsePluginImageUrl } from '../../../../../shared/plugins/images/plugin-image-url'
import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import type { WorkshopItem } from './history'

export type Personal = { own?: BotOwnSkillsView; projects: BotSkillProjectView[] }

export function gear(
  scan: SkillDiscoveryResult | undefined,
  personal: Personal | undefined,
  bots: readonly Bot[],
  bot?: Bot
): WorkshopItem[] {
  const items: WorkshopItem[] = []
  if (bot && personal) {
    const own = personal.own
    for (const skill of [...(own?.skills ?? []), ...(own?.agentOnly ?? [])]) {
      const visible = skill.loadedBy?.includes(bot.agent === 'claude' ? 'claude' : 'agents')
      items.push({
        id: `own:${englishTextHash(JSON.stringify([bot.id, skill.folder, skill.name]))}`,
        station: 'gear',
        kind: '技能',
        title: skill.name,
        description: skill.description ?? undefined,
        source: `${bot.name} · 个人技能`,
        key: 'personal',
        personId: bot.id,
        detail: visible == null ? '已装 · 引擎待核' : visible ? '个人目录可见' : '当前引擎未加载',
        candidates: visible ? [bot.id] : [],
        unavailable: visible === false,
        adopted: false
      })
    }
    for (const project of personal.projects) {
      if (project.status !== 'local') {
        continue
      }
      for (const skill of project.skills) {
        items.push({
          id: `linked:${englishTextHash(JSON.stringify([project.repoId, skill.name]))}`,
          station: 'gear',
          kind: '技能',
          title: skill.name,
          description: skill.description ?? undefined,
          source: `关联项目 · ${project.name}`,
          key: 'linked',
          personId: bot.id,
          detail: BOT_AGENTS_LISTING_LINKED_SKILLS.includes(bot.agent)
            ? '引擎只收到清单'
            : '已关联项目',
          candidates: bots
            .filter((b) => b.skillProjects?.includes(project.repoId))
            .map((b) => b.id),
          adopted: false
        })
      }
    }
  }
  if (scan) {
    const known = new Set(items.map((entry) => entry.title))
    const agents = [...new Set(bots.map((b) => b.agent))]
    for (const skill of scan.skills) {
      if (skill.sourceKind === 'repo' && known.has(skill.name)) {
        continue
      }
      const visible = new Set(
        agents.filter((agent) => isNativeChatSkillForAgent(agent, skill, scan))
      )
      const candidates = skill.installed
        ? bots
            .filter(
              (b) => visible.has(b.agent) && (skill.sourceKind !== 'repo' || b.id === bot?.id)
            )
            .map((b) => b.id)
        : []
      const matches = !!bot && candidates.includes(bot.id)
      items.push({
        id: `skill:${englishTextHash(skill.id)}`,
        station: 'gear',
        kind: '技能',
        title: skill.name,
        detail: !skill.installed ? '待安装' : matches ? '已装 · 引擎匹配' : '已装 · 未确认适用',
        source: skill.sourceLabel,
        description: skill.description ?? undefined,
        skillFile: skill.skillFilePath,
        candidates,
        personId: matches ? bot.id : undefined,
        unavailable: !matches,
        adopted: false
      })
    }
  }
  return [...new Map(items.map((i) => [i.id, i])).values()]
}

const pluginState = {
  running: '运行中',
  restarting: '重启中',
  idle: '待启动',
  pending: '待授权',
  disabled: '已停用',
  errored: '启动出错',
  invalid: '配置无效'
}
export function kits(plugins: PluginHostListEntry[]): WorkshopItem[] {
  return plugins.map((p) => {
    const icon = p.images?.icon?.url
    return {
      id: `kit:${p.pluginKey}`,
      key: p.pluginKey,
      title: p.name,
      kind: '插件',
      station: 'gear',
      source: `${p.publisher} · ${p.version}`,
      description: p.description,
      detail: p.needsReconsent ? '需要重新授权' : pluginState[p.status],
      needsOwner: p.needsReconsent || p.status === 'pending',
      icon: icon && parsePluginImageUrl(icon) ? icon : undefined,
      unavailable: p.needsReconsent || !['running', 'idle'].includes(p.status),
      adopted: false
    }
  })
}

export function wiring(
  bot: Bot | null,
  entries: BotConnectorEntry[],
  view: BotToolsView,
  list: McpServerList | null
): WorkshopItem[] {
  const tools = view.status === 'ready' && view.tools.agent === bot?.agent ? view.tools : null
  const result: WorkshopItem[] = []
  const apps = new Set<string>()
  if (bot) {
    for (const entry of entries) {
      const app = entry.kind === 'app' ? entry.tool : undefined
      if (app) {
        apps.add(app.name)
      }
      const missing =
        entry.needsOwner || app?.keyMissing || (app?.signIn && app.signIn.state !== 'signed-in')
      const active =
        app?.signIn?.state === 'signed-in' ||
        (entry.kind === 'imessage' && entry.imessage.status === 'connected')
      const warning = entry.kind === 'app' && entry.problem?.kind
      result.push({
        id: `link:${englishTextHash(JSON.stringify([bot.id, entry.key]))}`,
        key: entry.key,
        kind: '连接器',
        station: 'wiring',
        title: entry.title.service,
        server: app?.name,
        source: botConnectorTitleLine(entry.title, ' · '),
        personId: bot.id,
        detail: missing
          ? '待处理 · 查授权'
          : warning
            ? '连接待核'
            : active
              ? '已连接'
              : '已配置 · 连接待核',
        needsOwner: !!missing,
        unavailable: !!missing || !!warning,
        adopted: false
      })
    }
    if (tools && view.status === 'ready' && 'own' in tools) {
      for (const tool of tools.own) {
        if (apps.has(tool.name)) {
          continue
        }
        const problem = view.problems[tool.name]?.kind
        const issue = tool.keyMissing
          ? '缺少密钥'
          : problem === 'sign-in'
            ? '需要登录'
            : problem === 'failed'
              ? '上次连接失败'
              : problem
                ? '上次检查未确认'
                : ''
        result.push({
          id: `own-mcp:${englishTextHash(JSON.stringify([bot.id, tool.name]))}`,
          kind: '个人服务',
          station: 'wiring',
          title: tool.name,
          server: tool.name,
          personId: bot.id,
          source: `${bot.name} · MCP`,
          detail: issue || '已配置 · 连接待核',
          unavailable: !!issue,
          needsOwner: !!tool.keyMissing || problem === 'sign-in',
          adopted: false
        })
      }
      for (const tool of tools.inherited) {
        result.push({
          id: `inherited:${englishTextHash(JSON.stringify([bot.id, tool.name]))}`,
          kind: '个人服务',
          station: 'wiring',
          title: tool.name,
          server: tool.name,
          personId: bot.id,
          source: tool.plugin ? '由插件提供' : '沿用引擎配置',
          detail: '继承配置 · 连接待核',
          adopted: false
        })
      }
    }
  }
  for (const server of list?.servers ?? []) {
    const agent = bot && normalizeMcpAgentId(bot.agent)
    const problem =
      bot && agent && (list?.agentProblems?.[agent] ?? list?.agentProblems?.[bot.agent])
    const workspace = tools?.hostMcpWorkspaceKey
    const issue = !bot
      ? '先选员工'
      : tools?.hostMcpServers === false
        ? '员工未开启主机服务'
        : problem
          ? '引擎配置待修复'
          : agent && server.agentsOff.includes(agent)
            ? '该引擎已停用'
            : !tools?.hostMcpServers || !workspace
              ? '员工范围待核'
              : !isMcpServerOnInWorkspace(server.workspaces, workspace)
                ? '当前工作区未开启'
                : server.keyMissing
                  ? '缺少密钥'
                  : server.signIn && server.signIn.state !== 'signed-in'
                    ? '需要登录'
                    : ''
    result.push({
      id: `mcp:${server.id}`,
      key: server.id,
      kind: '主机服务',
      station: 'wiring',
      title: server.name,
      server: server.name,
      personId: bot?.id,
      source: server.plugin?.name ?? (server.transport === 'http' ? '主机 · HTTP' : '主机 · 命令'),
      detail: issue || (server.signIn ? '已登录 · 调用待核' : '范围匹配 · 连接待核'),
      needsOwner: !!server.keyMissing || (!!server.signIn && server.signIn.state !== 'signed-in'),
      unavailable: !!issue,
      adopted: false
    })
  }
  return result
}
