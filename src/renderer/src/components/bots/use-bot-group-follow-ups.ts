import { create } from 'zustand'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { NativeChatFollowUpBehavior } from '../../../../shared/native-chat/input/composer/native-chat-follow-up-behavior'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '../native-chat/drafts/native-chat-draft-scope'

// Both surfaces edit the same draft. Only a deliberate choice for the next send
// belongs here. The profile's default stays in settings.
type Choice = { mode: NativeChatFollowUpBehavior }
const useChoices = create<ReadonlyMap<string, Choice>>(() => new Map())

export function useBotGroupFollowUps(hostId: string | undefined, roomId: string) {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const fallback = useAppStoreKey('settings', (settings) =>
    settings ? (settings.botFollowUps ?? 'steer') : undefined
  )
  const key = JSON.stringify([profile, hostId, BOT_GROUP_DRAFT_SCOPE_PREFIX + roomId])
  const choice = useChoices((choices) => choices.get(key))

  function setMode(mode: NativeChatFollowUpBehavior) {
    const next = new Map(useChoices.getState())
    if (mode === fallback) {
      next.delete(key)
    } else {
      next.set(key, { mode })
    }
    useChoices.setState(next, true)
  }

  function accepted() {
    // An attachment or a lost receipt can delay confirmation past a newer choice.
    if (choice && useChoices.getState().get(key) === choice) {
      const next = new Map(useChoices.getState())
      next.delete(key)
      useChoices.setState(next, true)
    }
  }

  return { mode: choice?.mode ?? fallback, setMode, accepted }
}
