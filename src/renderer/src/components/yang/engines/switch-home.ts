import type { Bot } from '../../../../../shared/bot-types'
import type { AgentSessionHistoryResult } from '../../../../../shared/agent-session/agent-session-wire'
import type { callBotRpc } from '@/lib/bot-hosts'

// bots.update changes defaults. bots.chat.open deliberately reuses an existing Home,
// even if it still belongs to the previous engine. Only replace the confirmed idle Home.
export async function switchIdleHome(bot: Bot, call: typeof callBotRpc): Promise<Bot> {
  const { chatSessionId, agent, chatAgent, hostId } = bot
  if (!chatSessionId || !chatAgent || agent === chatAgent) {
    return bot
  }
  const history = await call<AgentSessionHistoryResult>(bot, 'agentSession.history', {
    sessionId: chatSessionId,
    direction: 'tail',
    limit: 1
  })
  const { page } = history
  if (
    !history.ok ||
    page.sessionId !== chatSessionId ||
    page.working !== false ||
    page.actionablePromptIds?.length !== 0 ||
    page.queuedMessages === undefined ||
    page.queuedMessages?.length
  ) {
    throw new Error('旧会话仍有工作、待答消息或状态尚未同步。处理完再切换主会话。')
  }
  const latest = async () => {
    const { bots } = await call<{ bots: Bot[] }>(bot, 'bots.list')
    return bots.find((b) => b.id === bot.id && b.hostId === hostId)
  }
  const current = await latest()
  if (
    !current ||
    current.agent !== agent ||
    current.chatAgent !== chatAgent ||
    current.chatSessionId !== chatSessionId
  ) {
    throw new Error('员工会话已变化，请核对后再切换。')
  }
  const { sessionId } = await call<{ sessionId: string }>(bot, 'bots.chat.reset', {
    botId: bot.id
  })
  const next = await latest()
  if (
    !next ||
    next.agent !== agent ||
    next.chatAgent !== agent ||
    next.chatSessionId !== sessionId ||
    sessionId === chatSessionId
  ) {
    throw new Error('新主会话尚未确认，请重新核对运行设置。')
  }
  return next
}
