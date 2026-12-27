import { translate } from '@/i18n/i18n'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { readHostBots } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { botGroupRoom, findBotGroupRoom, type BotGroup } from '../../../../../shared/bots/bot-group'
import { botGroupDraftAudience } from '../../../../../shared/bots/bot-group-mentions'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { currentDirectory } from '../company/directory-store'
import { lessonVersion, type LessonOrigin } from './lesson-origin'
import type { Directory } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { header } from '../../../../../shared/yang-knowledge/context'
import { updateDesk } from '../chat/inbox-store'
import type { localProjectLink } from '../chat/room-sources'
import { getKnowledgeContext } from '../knowledge/context'
import { checkTrialMaterial, lessonMarker, lessonTag, pendingTag, roomsFor } from './lesson'

const changed = () =>
  translate(
    'yangOffice.lessons.changed',
    'The training material, its adoption status or the seat has changed. Remove the old draft from the employee card and check again.'
  )

export async function reviewLesson(
  text: string,
  directory: Directory,
  group: BotGroup,
  roomId: string,
  resolve: typeof localProjectLink,
  proof: LessonOrigin
) {
  const { personId } = proof
  const marker = text.match(lessonMarker)?.[0]
  if (!marker || currentDirectory() !== directory || lessonMarker.test(text.replace(marker, ''))) {
    throw new Error(changed())
  }
  async function currentEdition() {
    const rows = await updateDesk({ action: 'list' })
    const edition = rows.find((item) => item.id === proof.rowId)
    if (!edition || lessonVersion(edition) !== proof.version || edition.integrity === 'changed') {
      throw new Error(changed())
    }
    return edition
  }
  const row = await currentEdition()
  function checkSeats(source: Delivery) {
    const groups = readBotGroupsOnHost('local') ?? []
    const target = findBotGroupRoom(groups, roomId)?.group
    const seat = target && roomsFor([target], directory, personId).find((s) => s.roomId === roomId)
    const original = findBotGroupRoom(groups, source.room)?.group
    const home =
      original &&
      roomsFor([original], directory, source.person).find((s) => s.roomId === source.room)
    if (
      currentDirectory() !== directory ||
      group.hostId !== 'local' ||
      group.id !== proof.groupId ||
      !target ||
      target.id !== group.id ||
      target.revision !== group.revision ||
      folderWorkspaceKey(target.folderWorkspaceId) !== proof.workspaceId ||
      !home ||
      home.archived ||
      !seat ||
      seat.archived ||
      pendingTag(source, seat) !== marker
    ) {
      throw new Error(changed())
    }
    const bots = readHostBots('local')
    const room = botGroupRoom(target, seat.threadId)
    const audience = botGroupDraftAudience(text, { ...target, members: room.members }, bots)
    if (
      audience === 'invalid' ||
      !audience.addressed ||
      audience.ids.length !== 1 ||
      audience.ids[0] !== personId ||
      !bots.some((bot) => bot.id === source.person && !bot.paused) ||
      !bots.some((bot) => bot.id === personId && !bot.paused) ||
      !room.members.some((m) => m.botId === personId && m.sessionId === proof.sessionId)
    ) {
      throw new Error(changed())
    }
    return { seat, home }
  }
  const { seat, home } = checkSeats(row)
  const here = row.room === roomId && row.person === personId
  if (!here) {
    const setups = useAppStore.getState().projectHostSetups ?? []
    const available = roomsFor([seat.group], directory, personId, home.group, (link) =>
      resolve(link, setups)
    )
    if (!available.some((s) => s.roomId === roomId)) {
      throw new Error(changed())
    }
    checkTrialMaterial(row, text)
  }
  // Finish hashing the original before fetching the current excerpt. Never share the file on trial.
  const [copy] = await updateDesk({ action: 'reference', room: row.room, id: row.id })
  if (
    !copy?.fileReference ||
    lessonVersion(copy) !== proof.version ||
    (here && !text.includes(copy.fileReference))
  ) {
    throw new Error(changed())
  }
  if (!here && text.includes(header)) {
    checkSeats(row)
    const intent =
      text.match(/^本次想试 (.+)$/m)?.[1] ?? text.match(/^可分享的做法和边界 (.+)$/m)?.[1]
    const fresh = await getKnowledgeContext({
      personId,
      projectId: group.id,
      taskId: seat.threadId,
      intent,
      // Adoption may change while the source is responding. Recheck it before the local grants.
      beforeGrantCheck: async () => {
        await currentEdition()
      },
      audience: 'project'
    })
    const normalize = (s: string) => s.replaceAll('@', '＠').replace(/\r?\n+/g, '\n')
    const excerpt = normalize(text.slice(text.indexOf(header))).split('\n')
    const lines = normalize(fresh.text).split('\n')
    const matches = proof.single
      ? lines.slice(1).includes(excerpt[1]) && !excerpt[2]?.startsWith('{')
      : lines.every((line, i) => line === excerpt[i]) && !excerpt[lines.length]?.startsWith('{')
    if (!fresh.text || !matches) {
      throw new Error(
        translate(
          'yangOffice.lessons.referenceChanged',
          'The knowledge base reference has changed or was withdrawn. Remove the old draft from the employee card and select a current method.'
        )
      )
    }
  }
  checkSeats(row)
  return text.replace(marker, lessonTag(row, seat))
}
