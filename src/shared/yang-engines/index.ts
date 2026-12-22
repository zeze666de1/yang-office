import { BOT_AGENTS, type BotAgent } from '../bot-types'
import { botAgentsNotRunnable, type BotAgentMenuModel } from '../bots/bot-agent-choices'

export function engineInventory(model: BotAgentMenuModel) {
  const unavailable = botAgentsNotRunnable(model)
  const installable = new Set(
    model.state === 'settled'
      ? model.rows.flatMap((row) => (row.kind === 'chat' && row.setup ? [row.agent] : []))
      : []
  )
  function state(agent: BotAgent) {
    if (model.state === 'loading') {
      return 'checking'
    }
    if (model.detection.detectedIds === null) {
      return 'check-failed'
    }
    const reason = unavailable[agent]
    if (reason === 'not-installed' && installable.has(agent)) {
      return 'installable'
    }
    return reason ?? 'ready'
  }

  return BOT_AGENTS.map((agent) => ({
    agent,
    state: state(agent),
    cli: model.state === 'settled' && model.detection.detectedIds?.includes(agent) === true
  }))
}
