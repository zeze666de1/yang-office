import { translate } from '@/i18n/i18n'
import type { BotGroup } from '../../../shared/bots/bot-group'

/** Number equal titles in roster order before any sorting by activity, as in recentRooms. */
export function botGroupRoomLabel(
  group: Pick<BotGroup, 'name' | 'threads'>,
  threadId: string | undefined
): string {
  if (!threadId) {
    return group.name
  }
  const threads = group.threads ?? []
  const selected = threads.find((thread) => thread.id === threadId)
  if (!selected) {
    return translate('bots.groups.newThreadTab', 'New thread')
  }
  const unnamed = translate('featureTips.botsTeammate.slackThread', 'Thread')
  const label = selected.title?.trim() || unnamed
  const peers = threads.filter((thread) => (thread.title?.trim() || unnamed) === label)
  if (peers.length === 1 && label !== group.name) {
    return label
  }
  // An owner can also have named a different thread literally "Notes · 1".
  const taken = new Set([group.name, ...threads.map((thread) => thread.title?.trim())])
  let index = 0
  for (const peer of peers) {
    do {
      index++
    } while (taken.has(`${label} · ${index}`))
    if (peer === selected) {
      break
    }
  }
  return `${label} · ${index}`
}
