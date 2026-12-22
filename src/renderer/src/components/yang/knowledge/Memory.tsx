import { useState } from 'react'
import { useHostBots } from '@/lib/bot-catalog'
import { Button } from '@/components/ui/button'
import { BotMemoryBody } from '@/components/settings/bots/BotSoulAndMemoryBodies'
import { useBotHome } from '@/components/settings/bots/use-bot-home-file'
import { openBotHomeFileTab } from '@/components/settings/bots/bot-home-file-open'
import { BotMemoryTopicFiles } from '@/components/bots/settings-view/BotMemoryTopicFiles'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'

export function PersonalMemory({ personId }: { personId: string }) {
  const [open, setOpen] = useState(false)
  const bot = useHostBots(LOCAL_EXECUTION_HOST_ID).find((b) => b.id === personId)
  const home = useBotHome(bot ?? null)
  return (
    <section className="space-y-2">
      <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '收起' : '查看'}员工个人记忆
      </Button>
      {open &&
        (bot && home ? (
          <div className="space-y-3 rounded-xl border p-3">
            <p className="text-xs text-muted-foreground">
              编辑 {bot.name} 的 MEMORY.md。跨项目生效，请勿记录客户资料。不会自动附加到项目群。
            </p>
            <BotMemoryBody
              bot={bot}
              home={home}
              onOpenAsFile={() => openBotHomeFileTab(bot, home, 'MEMORY.md')}
            >
              <BotMemoryTopicFiles bot={bot} home={home} />
            </BotMemoryBody>
          </div>
        ) : (
          <p role="status">本机员工目录暂不可用。</p>
        ))}
    </section>
  )
}
