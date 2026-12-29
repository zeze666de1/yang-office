import { useMemo, type ReactNode } from 'react'
import {
  TranslationScopeContext,
  useIntlLocale,
  useTranslate,
  type Translate
} from '@/i18n/use-translate'
import {
  NativeChatViewTabContext,
  type NativeChatViewTab
} from '@/components/native-chat/pane/ownership/native-chat-view-memory'
import type { Bot } from '../../../../../shared/bot-types'
import { normalizeSupportedUiLocale } from '../../../../../shared/i18n/ui-locale'
import { cardOf } from '../../../../../shared/yang-company/directory'
import { useDirectory } from '../company/directory-store'

const greetings: Record<string, string> = {
  gm: '想办成什么事？咱们一起理理先做什么、谁来接手。',
  hr: '想找人搭把手？说说要做的事，咱们一起挑人。',
  ops: '说个现场的小难题吧，咱们从客人的角度想想。',
  design: '有张图拿不准？发来一起看看配色和布局。',
  qa: '把原稿和改稿发来，我帮你找找哪里还没对上。',
  production: '有个点子想做成实物？咱们先看看怎么打样。',
  eng: '哪一步最费时间？说来听听，我帮你找个省事的办法。',
  km: '想查哪条规定？给我几个关键词，一起找出处。',
  fin: '把报价单发来吧，咱们一起算算每份要花多少钱。',
  works: '哪里用着不顺手？发张截图，我帮你排查。'
}

// Keep the native empty state, including a colleague's own SOUL introduction.
// Scope only its fallback and the composer hints to the office, never other Orca tabs.
export function ChatLanguage({
  tab,
  bot,
  lead,
  archived,
  children
}: {
  tab: NativeChatViewTab | null
  bot?: Bot
  lead?: string
  archived?: boolean
  children: ReactNode
}) {
  const { directory } = useDirectory()
  const intlLocale = useIntlLocale()
  const translate = useTranslate()
  const role = bot && cardOf(directory, bot).departmentId
  const name = bot?.name
  const paused = bot?.paused
  const value = useMemo(() => {
    const chinese = normalizeSupportedUiLocale(intlLocale) === 'zh'
    const t: Translate = (key, fallback, options) => {
      if (chinese) {
        if (name) {
          if (key === 'components.native-chat.state.empty.title' && options?.value0 === name) {
            return name
          }
          if (key === 'bots.chat.emptySubtitle') {
            return paused
              ? '我暂时休息，恢复工作后再聊吧。'
              : (role && Object.hasOwn(greetings, role) && greetings[role]) ||
                  '想聊什么？说个想法，或者发份文件，咱们一起看。'
          }
          if (key === 'bots.chat.mentionPlaceholder') {
            return paused ? '这位同事已暂停工作' : `跟${name}说说你的想法…`
          }
        } else {
          if (key === 'bots.groups.startAConversationWithThisGroupMentionBots') {
            return archived
              ? '项目已归档，恢复后可以继续交办。'
              : lead
                ? `不点名就交给${lead}。想找哪位同事，@ 对方就好。`
                : '先 @ 一位同事，再说说想要什么成果。'
          }
          if (key === 'bots.groups.composerPlaceholder') {
            return archived
              ? '项目已归档'
              : lead
                ? '说说要做什么，想改就接着说…'
                : '点「找同事」或输入 @ 来点名…'
          }
          if (key === 'bots.groups.starting') {
            return '等待接手'
          }
          if (key === 'bots.groups.deliveryUnconfirmed') {
            return '暂未确认送达'
          }
          if (key === 'bots.groups.continuedInNextMessage') {
            return '已接上你的下一条消息'
          }
          if (key === 'auto.lib.resume.sleeping.agent.session.f235f604fd') {
            return '这位同事的会话暂时接不上。原消息已保留。'
          }
          if (key === 'bots.groups.whoAnswers') {
            return lead ? `群回复设置。项目里不点名时由${lead}接手。` : '群回复设置'
          }
          if (key === 'bots.groups.allBots') {
            return '全体同事'
          }
          if (key === 'bots.groups.allBotsCount') {
            return `全体同事 · ${options?.count}`
          }
          if (key === 'bots.groups.onlyWhenMentioned') {
            return '需要点名'
          }
          if (key === 'bots.groups.correctMention') {
            return '请核对点名'
          }
          if (key === 'bots.groups.unavailableBot') {
            return '这位同事暂时不在'
          }
          if (key === 'bots.groups.mentionedCount') {
            return `已点名 ${options?.count} 位同事`
          }
        }
      }
      return translate(key, fallback, options)
    }
    return { intlLocale, t }
  }, [intlLocale, translate, name, role, paused, lead, archived])
  return (
    <TranslationScopeContext.Provider value={value}>
      <NativeChatViewTabContext value={tab}>{children}</NativeChatViewTabContext>
    </TranslationScopeContext.Provider>
  )
}
