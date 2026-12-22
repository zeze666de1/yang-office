import { useMemo, type ComponentProps } from 'react'
import { BotFaceContext } from '@/components/bots/bot-face-context'
import { SidebarBotsSection } from '@/components/bots/SidebarBotsSection'
import {
  TranslationScopeContext,
  useIntlLocale,
  useTranslate,
  type Translate
} from '@/i18n/use-translate'
import { useHostBots } from '@/lib/bot-catalog'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { normalizeSupportedUiLocale } from '../../../../../shared/i18n/ui-locale'
import { officeRoster } from '../../../../../shared/yang-company/directory'
import { useDirectory } from '../company/directory-store'
import { officeFaces } from '../growth/Portrait'
import { officeOutfits } from '../growth/wardrobe'
import { useLifePreferences } from '../life/preferences'

// Leave custom pictures, remote identities and the native sidebar's status badges intact.
export default function OfficeSidebar(props: ComponentProps<typeof SidebarBotsSection>) {
  const bots = useHostBots(LOCAL_EXECUTION_HOST_ID)
  const { directory } = useDirectory()
  const preferences = useLifePreferences()
  const faces = useMemo(() => {
    const roster = officeRoster(directory, bots, [])
    const outfits = officeOutfits(roster, bots, preferences)
    const defaults = bots.filter(
      (bot) => !bot.avatarOutfit && (!bot.avatar || parseBotAvatar(bot.avatar)?.kind === 'mascot')
    )
    const ids = new Set(defaults.map((bot) => bot.id))
    return officeFaces(
      roster.filter((person) => ids.has(person.id)),
      (id) => outfits.get(id)
    )
  }, [bots, directory, preferences])
  const intlLocale = useIntlLocale()
  const translate = useTranslate()
  const language = useMemo(() => {
    const chinese = normalizeSupportedUiLocale(intlLocale) === 'zh'
    const t: Translate = (key, fallback, options) => {
      if (chinese) {
        if (key === 'bots.section.title') {
          return '同事与群聊'
        }
        if (key === 'bots.section.collapse') {
          return '收起同事与群聊'
        }
        if (key === 'bots.section.expand') {
          return '展开同事与群聊'
        }
      }
      return translate(key, fallback, options)
    }
    return { intlLocale, t }
  }, [intlLocale, translate])
  return (
    <TranslationScopeContext.Provider value={language}>
      <BotFaceContext.Provider value={faces}>
        <SidebarBotsSection {...props} />
      </BotFaceContext.Provider>
    </TranslationScopeContext.Provider>
  )
}
