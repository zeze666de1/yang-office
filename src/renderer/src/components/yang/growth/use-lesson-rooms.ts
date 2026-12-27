import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { localProjectLink } from '../chat/room-sources'
import type { Company } from '../company/roster'
import { roomsFor } from './lesson'

export function useLessonRooms(
  { groups, directory }: Pick<Company, 'groups' | 'directory'>,
  source?: BotGroup,
  personId?: string
) {
  const setups = useAppStoreKey('projectHostSetups')
  if (!source || !personId) {
    return []
  }
  return roomsFor(groups, directory, personId, source, (link) => localProjectLink(link, setups))
}
