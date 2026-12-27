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
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { normalizeSupportedUiLocale } from '../../../../../shared/i18n/ui-locale'
import { useDirectory } from '../company/directory-store'
import { useIdentityFaces } from '../company/identity-faces'
import type { OfficePerson } from '../company/roster'
import { withGrowthPortraits } from '../growth/Portrait'
import { useGrowth } from '../growth/use-growth'

// The sidebar supplies its own live status. Only the roster's appearance is needed here.
const noActivity: OfficePerson[] = []

// Leave custom pictures, remote identities and the native sidebar's status badges intact.
export default function OfficeSidebar(props: ComponentProps<typeof SidebarBotsSection>) {
  const bots = useHostBots(LOCAL_EXECUTION_HOST_ID)
  const { directory } = useDirectory()
  const eligible = useIdentityFaces(directory, bots)
  const growth = useGrowth(noActivity)
  const faces = useMemo(() => withGrowthPortraits(eligible, growth), [eligible, growth])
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
