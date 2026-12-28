import { useState } from 'react'
import {
  ArchiveRestore,
  Box,
  Cable,
  Gem,
  Pin,
  PinOff,
  PlugZap,
  Puzzle,
  WandSparkles
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { openBotConnectorsTab, openBotSettingsPage } from '@/components/bots/bot-settings-open'
import { openMcpServersSettings } from '@/components/settings/navigation/open-mcp-servers-settings'
import { botTarget, ownBotHost } from '@/lib/bot-hosts'
import { appStoreActions } from '@/store/actions'
import { deliveryLinks } from '../chat/room-receipts'
import { Records } from './Records'
import { hint, row } from '../company/elements'
import { Workpad, type Destinations } from './Workpad'
import { setShortcut, type Setting } from './preferences'
import { usableTool } from './facility'
import { Workpiece } from './Workpiece'
import { Improvement } from './SuggestionCard'
import type { Suggestion } from './improvement'
import type { Workshop, WorkshopItem } from './use-workshop'

const icons = {
  技能: WandSparkles,
  插件: Puzzle,
  发现: Gem,
  主机服务: PlugZap,
  个人服务: Cable,
  连接器: Cable
}

export function ItemIcon({ item }: { item: WorkshopItem }) {
  const [failed, setFailed] = useState(false)
  const Icon = icons[item.kind]
  return (
    <span
      className="yw-item-icon grid size-9 shrink-0 place-items-center rounded-lg border"
      data-kind={item.station}
      aria-hidden
    >
      {item.icon && !failed ? (
        <img
          src={item.icon}
          alt=""
          className="size-6 object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon className="size-5" />
      )}
    </span>
  )
}

export function openConnectors(store: Workshop, key?: string) {
  if (store.bot && !openBotConnectorsTab(store.bot, key)) {
    openBotSettingsPage(store.bot.id, 'connectors')
  }
}

function Settings({ item, store }: { item: WorkshopItem; store: Workshop }) {
  const { bot } = store
  switch (item.kind) {
    case '插件':
      return (
        <Button variant="outline" size="sm" onClick={() => appStoreActions.openPluginsPage()}>
          查看或管理插件
        </Button>
      )
    case '连接器':
      return (
        <Button variant="outline" size="sm" onClick={() => openConnectors(store, item.key)}>
          检查这条连接
        </Button>
      )
    case '主机服务':
      return (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              openMcpServersSettings(bot ? botTarget(bot) : ownBotHost().target, item.key)
            }
          >
            打开这条线路
          </Button>
          {bot && (
            <Button variant="ghost" size="sm" onClick={() => openBotSettingsPage(bot.id, 'tools')}>
              员工服务开关
            </Button>
          )}
        </>
      )
    case '个人服务':
      return (
        bot && (
          <Button variant="outline" size="sm" onClick={() => openBotSettingsPage(bot.id, 'tools')}>
            查看个人服务
          </Button>
        )
      )
    case '技能':
      return (
        <>
          {bot && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openBotSettingsPage(bot.id, 'skills')}
            >
              看个人技能和关联项目
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => appStoreActions.openSkillsPage()}>
            去技能库管理
          </Button>
        </>
      )
    case '发现':
      return null
  }
}

type BenchProps = Destinations & {
  item: WorkshopItem
  store: Workshop
  setting?: Setting
  opened?: boolean
  plan?: Suggestion
  selectPerson: (id: string) => void
}

export function Bench({
  item,
  store,
  setting,
  opened,
  plan,
  go,
  selectPerson,
  onPerson,
  onProject
}: BenchProps) {
  const mode = setting?.mode
  const {
    bot,
    company: { people }
  } = store
  const candidates = people.filter((p) => item.candidates?.includes(p.id) && p.seated)
  const report = item.report
  const links = report ? deliveryLinks(report.turn) : []
  const set = (choice: 'pin' | 'off' | null) => {
    if (!bot) {
      return
    }
    const firstPin =
      choice === 'pin' && !setting ? { projectId: store.threadId ?? store.room?.id } : undefined
    if (!setShortcut(bot.id, item, choice, firstPin)) {
      toast('本次选择只在当前窗口有效。')
    }
  }
  return (
    <article className="yw-bench min-w-0 space-y-3 rounded-xl border bg-card p-3 text-card-foreground">
      <div className={row}>
        <ItemIcon item={item} />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold wrap-anywhere">{item.title}</h3>
          <p className={`${hint} wrap-anywhere`}>
            {item.kind} · {item.source}
          </p>
        </div>
        {bot && !item.retired && mode !== 'off' && (
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={mode === 'pin'}
            onClick={() => set(mode === 'pin' ? null : 'pin')}
          >
            {mode === 'pin' ? <PinOff /> : <Pin />}
            {mode === 'pin' ? '取下快捷项' : '挂在手边'}
          </Button>
        )}
      </div>
      <div className={`${row} text-xs`}>
        <strong>{item.detail}</strong>
        {item.called && <span>有该服务的调用完成记录</span>}
        {item.adopted && <span>同轮有作品被采用</span>}
      </div>
      {item.description && (
        <p className="scrollbar-sleek max-h-64 overflow-auto whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere">
          {item.description}
        </p>
      )}
      {item.skillFile && (
        <details className="text-xs">
          <summary className="cursor-pointer">技能文件位置</summary>
          <p className="mt-1 font-mono wrap-anywhere">{item.skillFile}</p>
        </details>
      )}
      {report && (
        <div className="space-y-2">
          {links.length > 0 && (
            <p className={hint}>原帖有 {links.length} 个文件链接，回群查看原件。</p>
          )}
          <div className={row}>
            <Button variant="outline" size="sm" onClick={() => onProject(report.room)}>
              回总办群看原件
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onPerson(report.turn.botId)}>
              问发现岗
            </Button>
          </div>
        </div>
      )}
      {!!candidates.length && (
        <div className="space-y-1">
          <p className={hint}>目录匹配 · 点名字换人，当前会话能否加载还要核对</p>
          <div className={row}>
            {candidates.map((p) => (
              <Button
                key={p.id}
                size="xs"
                variant={p.id === bot?.id ? 'secondary' : 'outline'}
                aria-pressed={p.id === bot?.id}
                onClick={() => selectPerson(p.id)}
              >
                {p.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      {!item.retired && (
        <div className={row}>
          <Settings store={store} item={item} />
        </div>
      )}
      {item.retired ? (
        <p className={hint}>当前暂不可用，可以从下方原群回看样件与经办人。</p>
      ) : mode === 'off' ? (
        <div className={row}>
          <p className={hint}>这位同事暂时搁下了它。原配置和旧作品都保留。</p>
          <Button size="sm" variant="outline" onClick={() => set('pin')}>
            <ArchiveRestore />
            重新摆出来
          </Button>
        </div>
      ) : (
        <>
          {plan && bot && go && (
            <Improvement store={store} item={item} personId={bot.id} go={go} plan={plan} />
          )}
          {bot && !bot.paused && usableTool(item, bot.id) && (
            <Workpiece store={store} item={item} personId={bot.id} setting={setting} go={go} />
          )}
          <Workpad
            store={store}
            item={item}
            onPerson={onPerson}
            onProject={onProject}
            initial={opened && mode === 'pin' ? setting?.open : undefined}
          />
          {bot && (
            <div className={row}>
              <Button variant="ghost" size="xs" onClick={() => set('off')}>
                <Box />
                先收起来
              </Button>
              <p className={hint}>只停用这位同事在这里的快捷操作，保留共享工具。</p>
            </div>
          )}
        </>
      )}
      <Records item={item} onPerson={onPerson} onProject={onProject} />
    </article>
  )
}
