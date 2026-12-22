import { Cable, PlugZap, Puzzle, ScrollText, WandSparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openMcpServersSettings } from '@/components/settings/navigation/open-mcp-servers-settings'
import { botTarget, ownBotHost } from '@/lib/bot-hosts'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { appStoreActions } from '@/store/actions'
import { hint, row } from '../company/elements'
import { openConnectors } from './Bench'
import { dayOf } from './history'
import { DailyPaper } from './DailyPaper'
import { Workpad } from './Workpad'
import type { Workshop, WorkshopStation } from './use-workshop'
export function ShelfTools({
  station,
  store,
  onReport,
  onPerson,
  onProject
}: {
  station: WorkshopStation
  store: Workshop
  onReport: (id: string) => void
  onProject: (id: string) => void
  onPerson: (id: string) => void
}) {
  const { main, news, bot, newsProblem, items } = store
  const today = useNowSnapshot(60_000, dayOf)
  const reports = items
    .filter((item) => item.report && dayOf(item.report.post.createdAt) === today)
    .sort((a, b) => (b.report?.post.sequence ?? 0) - (a.report?.post.sequence ?? 0))
  if (station === 'discovery') {
    return (
      <div className="space-y-2 text-xs leading-relaxed">
        <DailyPaper
          key={today}
          today={today}
          revision={store.revision}
          trial={
            bot
              ? (version) => (
                  <Workpad
                    key={version}
                    store={store}
                    initial="try"
                    item={{
                      id: `paper:${version}`,
                      title: `${today} · 本机发现`,
                      kind: '发现',
                      station: 'discovery',
                      source: '本机原稿',
                      detail: '只分享你填写的样件和做法。',
                      adopted: false
                    }}
                    onProject={onProject}
                    onPerson={onPerson}
                  />
                )
              : undefined
          }
        />
        <p role="status">
          <b>群内回帖</b> · 北京时间 {today} ·{' '}
          {!main
            ? '暂未定位总办群。'
            : newsProblem
              ? '今天的回帖待核。'
              : !news.data
                ? '正在查看总办群…'
                : reports.length
                  ? `今天有 ${reports.length} 条相关回帖，内容见原文。`
                  : '当前页未见今天的回帖，旧稿按原日期展示。'}
        </p>
        <div className={row}>
          {reports.length > 0 && (
            <Button size="xs" variant="outline" onClick={() => onReport(reports[0].id)}>
              读今天的回帖
            </Button>
          )}
          {main && (
            <Button size="xs" variant="outline" onClick={() => onProject(main.id)}>
              去总办群
            </Button>
          )}
          {news.data?.hasEarlier && (
            <Button size="xs" variant="outline" onClick={() => void news.loadEarlier()}>
              查更早记录
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={() => appStoreActions.openAutomationsPage()}>
            <ScrollText />
            看本档定时任务
          </Button>
        </div>
      </div>
    )
  }
  if (station === 'wiring') {
    return (
      <div className="space-y-2">
        <p className="text-xs leading-relaxed">
          主机 → {bot?.agent ?? '引擎'} → {bot?.name ?? '员工'} → 服务。这里只读现有配置和调用记录。
        </p>
        <div className={row}>
          {bot && (
            <Button size="xs" variant="outline" onClick={() => openConnectors(store)}>
              <Cable />
              接入应用
            </Button>
          )}
          <Button
            size="xs"
            variant="outline"
            onClick={() => openMcpServersSettings(bot ? botTarget(bot) : ownBotHost().target)}
          >
            <PlugZap />
            主机 MCP 设置
          </Button>
          {!!store.unresolved.length && <span className={hint}>部分连接尚待核实</span>}
        </div>
      </div>
    )
  }
  return (
    <div className={row}>
      <Button size="xs" variant="outline" onClick={() => appStoreActions.openSkillsPage()}>
        <WandSparkles />
        查看或安装技能
      </Button>
      <Button size="xs" variant="outline" onClick={() => appStoreActions.openPluginsPage()}>
        <Puzzle />
        选插件套件
      </Button>
      <span className="text-xs leading-relaxed">先拿副本试。取下快捷项会保留工具和作品。</span>
    </div>
  )
}
