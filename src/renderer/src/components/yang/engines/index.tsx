import { appStoreActions } from '@/store/actions'
import { EmployeeSessions } from './SessionFacts'
import { UsageLedger } from './UsageLedger'
import { useLoginHints } from './use-login-hints'
import { useRef, useState } from 'react'
import { useConfirmBotAgentSwitch } from '@/components/bots/bot-home-chat-confirm'
import { switchIdleHome } from './switch-home'
import { MessageSquare, RefreshCw, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { botAgentLabel, botErrorMessage } from '@/components/bots/bot-presentation'
import { updateBotReporting } from '@/components/bots/bot-update-reporting'
import { useBotAgentMenu } from '@/components/bots/use-bot-agent-choices'
import { openAgentSettingsAction } from '@/components/settings/navigation/open-agent-settings'
import {
  BotAgentSettings,
  BotPermissionSettings
} from '@/components/settings/bots/BotGeneralSettings'
import { Button } from '@/components/ui/button'
import { openBotHome, refreshBotHost, useHostBots } from '@/lib/bot-catalog'
import { botHostTarget, callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '../../../../../shared/bot-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { engineInventory } from '../../../../../shared/yang-engines'

export { UsageLedger }

export type EnginePanelProps = { personId?: string; projectId?: string }

const status = {
  checking: '检测中',
  ready: '支持原生聊天',
  installable: '可安装',
  'check-failed': '检测失败',
  'not-installed': '未检测到',
  off: '已停用',
  'too-old': '需升级',
  ssh: 'SSH 不支持聊天',
  wsl: 'WSL 不支持聊天',
  subfolder: '子目录不支持',
  'not-on-host': '主机不支持',
  windows: 'Windows 不支持聊天'
}

function EmployeeSettings({ bot, inProject }: { bot: Bot; inProject: boolean }) {
  const [permissions, setPermissions] = useState(false)
  const confirmSwitch = useConfirmBotAgentSwitch()
  const switching = useRef(false)
  const [pending, setPending] = useState(false)
  const mismatched = bot.chatSessionId && bot.chatAgent && bot.chatAgent !== bot.agent
  const align = async (saved: Bot) => {
    if (switching.current) {
      return null
    }
    switching.current = true
    setPending(true)
    return switchIdleHome(saved, callBotRpc)
      .catch((error: unknown) => {
        toast.error(botErrorMessage(error))
        return null
      })
      .finally(() => {
        switching.current = false
        setPending(false)
        void refreshBotHost(saved.hostId)
      })
  }
  const update = async (updates: Parameters<typeof updateBotReporting>[1]) => {
    if (switching.current) {
      return null
    }
    const saved = await updateBotReporting(bot, updates)
    if (
      !saved ||
      !updates.agent ||
      updates.agent === bot.agent ||
      saved.chatSessionId !== bot.chatSessionId
    ) {
      return saved
    }
    // BotAgentSettings has already confirmed a fresh Home with the user.
    return align(saved)
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-medium">
          {bot.name} · {botAgentLabel(bot.agent)}
        </h3>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            if (!openBotHome(bot)) {
              toast.error('暂时无法打开员工工作区，请刷新后重试。')
            }
          }}
        >
          <MessageSquare />
          {mismatched ? '打开原会话' : '打开会话'}
        </Button>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        {inProject && '此设置适用于该员工参与的所有项目。'}
        模型和推理强度随引擎提供的选项变化，下条消息生效。切换引擎会在空闲时新建主会话，原会话保留在历史中。
      </p>
      <BotAgentSettings bot={bot} update={update} />
      {pending ? (
        <p role="status" className="text-xs">
          正在核对并切换主会话…
        </p>
      ) : (
        mismatched &&
        bot.chatAgent && (
          <div className="space-y-2 rounded-md border p-3 text-xs">
            <p>
              员工默认引擎已设为 {botAgentLabel(bot.agent)}，当前主会话仍用{' '}
              {botAgentLabel(bot.chatAgent)}。结束待办后可切换，历史会话会保留。
            </p>
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={async () => {
                if (await confirmSwitch(bot, bot.agent)) {
                  await align(bot)
                }
              }}
            >
              用 {botAgentLabel(bot.agent)} 新建主会话
            </Button>
          </div>
        )
      )}
      {bot.launch?.options?.effort && (
        <p className="text-xs text-muted-foreground">
          已指定推理强度 · {bot.launch.options.effort}
        </p>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-expanded={permissions}
        onClick={() => setPermissions(!permissions)}
      >
        {permissions ? '收起权限' : '查看和设置工具权限'}
      </Button>
      {permissions && <BotPermissionSettings bot={bot} update={update} />}
    </div>
  )
}

export default function EnginePanel({ personId, projectId }: EnginePanelProps = {}) {
  const [ledger, setLedger] = useState(false)
  const bots = useHostBots(LOCAL_EXECUTION_HOST_ID)
  const bot = bots.find((entry) => entry.id === personId)
  const { model } = useBotAgentMenu(LOCAL_EXECUTION_HOST_ID, true)
  const detection = model.state === 'settled' ? model.detection : null
  const inventory = engineInventory(model)
  const ready = inventory.filter((entry) => entry.state === 'ready')
  const connected = inventory.filter((row) => row.cli || row.state === 'ready')
  const missing = inventory.filter(
    (row) => !row.cli && (row.state === 'installable' || row.state === 'not-installed')
  )
  const { hints, refreshLogin } = useLoginHints(
    connected.some(({ agent }) => agent === 'antigravity'),
    connected.some(({ agent }) => agent === 'codex' || agent === 'claude')
  )
  const current = inventory.find((entry) => entry.agent === bot?.agent)
  return (
    <section
      aria-label="员工引擎"
      className="scrollbar-sleek min-h-0 min-w-0 flex-1 overflow-y-auto p-4 text-foreground"
    >
      <div className="mx-auto max-w-2xl space-y-4">
        {bot ? (
          <EmployeeSettings key={bot.id} bot={bot} inProject={Boolean(projectId)} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {personId
              ? '未找到该本机员工，请检查员工列表。'
              : '选择员工后可设置引擎、模型和工具权限。'}
          </p>
        )}
        {bot && (
          <EmployeeSessions
            key={JSON.stringify([bot.id, projectId])}
            personId={bot.id}
            projectId={projectId}
          />
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={ledger}
          onClick={() => setLedger(!ledger)}
        >
          {ledger ? '收起账本' : '打开用量账本'}
        </Button>
        {ledger && <UsageLedger personId={personId} projectId={projectId} />}
        <div className="space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">本机引擎</h3>
            <div className="flex flex-wrap gap-1">
              <Button
                size="sm"
                type="button"
                variant="ghost"
                disabled={!detection || detection.isRefreshing}
                onClick={() => {
                  refreshLogin()
                  void detection
                    ?.refresh()
                    .catch((error: unknown) => toast.error(botErrorMessage(error)))
                }}
              >
                <RefreshCw />
                {detection?.isRefreshing ? '检测中' : '重新检测'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  appStoreActions.openSettingsTarget({
                    pane: 'accounts',
                    repoId: null,
                    hostScope: { kind: 'local' }
                  })
                  appStoreActions.openSettingsPage()
                }}
              >
                登录与账号
              </Button>
              <Button
                size="sm"
                type="button"
                variant="outline"
                onClick={openAgentSettingsAction(botHostTarget(LOCAL_EXECUTION_HOST_ID)).onClick}
              >
                <Settings2 />
                接入设置
              </Button>
            </div>
          </div>
          <p role="status" className="text-xs leading-5 text-muted-foreground">
            {!detection ? (
              '正在检测引擎…'
            ) : detection.detectedIds === null ? (
              '检测失败，请重新检测。'
            ) : (
              <>
                支持 {inventory.length} 种，{ready.length} 种支持原生聊天。
                {missing.length} 种未检测到客户端。
              </>
            )}
            {current && current.state !== 'ready' && (
              <span className="block">当前引擎 · {status[current.state]}</span>
            )}
          </p>
          {connected.length > 0 && (
            <div className="space-y-1 text-xs">
              <h4 className="font-medium">已识别客户端与登录状态</h4>
              <ul className="divide-y">
                {connected.map(({ agent, state }) => (
                  <li
                    key={agent}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span>
                      {botAgentLabel(agent)}
                      {agent === bot?.agent && ' · 当前'}
                    </span>
                    <span className="text-muted-foreground">
                      {status[state]} · {hints[agent] ?? '会话内核实登录'}
                    </span>
                  </li>
                ))}
              </ul>
              {hints.antigravity === 'CLI 未登录' && (
                <p>
                  从“登录与账号”打开 Antigravity，或用 agy 客户端的 <code>login</code>{' '}
                  命令完成授权后重新检测。
                </p>
              )}
              <p className="leading-5 text-muted-foreground">
                登录信息来自本机客户端。实际回复和剩余额度需在会话中核实。
              </p>
            </div>
          )}
          {missing.length > 0 && (
            <p className="text-xs leading-5 text-muted-foreground">
              未检测到客户端 · {missing.map(({ agent }) => botAgentLabel(agent)).join('、')}
            </p>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer py-1 font-medium">查看全部引擎与安装状态</summary>
            <p className="py-2 leading-5 text-muted-foreground">
              命令行和聊天能力分别检测。登录、额度和实际回复需在会话中确认。
            </p>
            <ul className="divide-y">
              {inventory.map(({ agent, state, cli }) => (
                <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={agent}>
                  <span>
                    {botAgentLabel(agent)}
                    {agent === bot?.agent && ' · 当前'}
                  </span>
                  <span className="text-muted-foreground">
                    {cli && '已识别命令行 · '}
                    {status[state]}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </section>
  )
}
