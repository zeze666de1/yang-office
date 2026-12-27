import { addressedGroupDraft } from '@/components/bots/bot-group-room-tools'
import { findMissingNativeChatComposerDraftImages } from '@/components/native-chat/drafts/native-chat-composer-draft-image-check'
import { decodeBase64Bytes } from '@/lib/base64-bytes'
import { botGroupRoom, findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import {
  botGroupReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { citation, handoffCopies } from '../building/stations/editions'
import { updateDesk } from '../chat/inbox-store'
import { officeRouting } from '../chat/room-routing'
import { checkRoom } from '../company/native-group'
import { prepareEmptyGroupDraft } from '../company/project-draft'
import type { Company } from '../company/roster'
import type { WorkAttachment } from '../works'
import { keepPng, maxPictures, referenceImages, retainedReferences } from './reference-images'

type Revision = {
  row: Delivery
  rows: readonly Delivery[]
  scope: 'part' | 'whole'
  description: string
  attachments: WorkAttachment[]
}

function originalPng(row: Delivery, copy?: Delivery) {
  // The desktop preview verifies the cabinet digest and returns the original file bytes.
  if (
    !row.sha256 ||
    copy?.id !== row.id ||
    copy.room !== row.room ||
    copy.person !== row.person ||
    copy.operation !== row.operation ||
    copy.filename !== row.filename ||
    copy.sha256 !== row.sha256 ||
    !copy.preview?.startsWith('data:image/png;base64,')
  ) {
    throw new Error('未能核实原图、版本或原作者。请回成品柜查看这一版。')
  }
  const bytes = decodeBase64Bytes(copy.preview.slice(copy.preview.indexOf(',') + 1))
  if (bytes.length !== row.bytes) {
    throw new Error('原图大小已变化，请回成品柜核对。')
  }
  return bytes
}

function revisionText(
  { row, scope, description, attachments }: Revision,
  agent: string,
  references: string[]
) {
  return [
    `${agent === 'codex' ? '$imagegen ' : ''}请用绘图工具${scope === 'whole' ? '重做第一张图' : '只改第一张图的指定位置，其余不变'}。`,
    description,
    `保留原图，另交新图。原件 ${citation(row).replaceAll('@', '＠')} · 留版 ${row.id}`,
    attachments.length && '其余图片和文件仅供参考，不修改参考件。',
    ...references.map((reference) => `参考${reference}`)
  ]
    .filter(Boolean)
    .join('\n')
}

export async function prepareRevisionDraft(input: Revision, company: Company, signal: AbortSignal) {
  const { row, rows, attachments } = input
  const { groups, directory } = company
  const channel = findBotGroupRoom(groups, row.room)
  if (!channel || company.problem || channel.group.hostId !== 'local') {
    throw new Error('找不到原话题，请先核对工作群。')
  }
  const { group: original, threadId } = channel
  const seat = botGroupRoom(original, threadId).members.find((m) => m.botId === row.person)
  if (!seat || !company.people.some((p) => p.id === row.person && p.seated)) {
    throw new Error('原作者已不在这个话题的工位上，请先核对成员。')
  }
  await prepareEmptyGroupDraft({ directory, threadId }, signal, async () => {
    const paths = referenceImages(attachments)
    if (paths.length >= maxPictures) {
      throw new Error('请为原图留一个位置，移除一张参考图再试。')
    }
    const files = retainedReferences(attachments)
      .filter((a) => a.id !== row.id)
      .map((a) => {
        const file = rows.find((f) => f.id === a.id && f.room === row.room)
        if (!file || a.version !== file.id) {
          throw new Error('参考件不属于原话题或已换版，请重新选取。')
        }
        return file
      })
    const references = await handoffCopies(row.room, files)
    signal.throwIfAborted()
    const [copy] = await updateDesk({ action: 'preview', id: row.id })
    signal.throwIfAborted()
    const first = await keepPng(row.filename, originalPng(row, copy))
    const images = [first.id, ...paths].map((path) => ({ id: createNonSecureContextUuid(), path }))
    if ((await findMissingNativeChatComposerDraftImages(images)).size) {
      throw new Error('原图或参考图已失效，请重新附图。')
    }
    signal.throwIfAborted()
    const { group, members } = await checkRoom(original, directory, signal)
    if (threadId && !group.threads?.some((thread) => thread.id === threadId)) {
      throw new Error('原话题已移除，意见还在这里。')
    }
    const topic = botGroupRoom(group, threadId)
    const project = projectOf(directory, group)
    const author = members.find((b) => b.id === row.person)
    if (
      !author ||
      author.paused ||
      project.archivedAt ||
      isReleased(project, group, row.person) ||
      isReleased(project, topic, row.person) ||
      !topic.members.some((m) => m.botId === row.person && m.sessionId === seat.sessionId)
    ) {
      throw new Error('原话题或作者工位已变化，未转给其他人。')
    }
    const body = revisionText(input, author.agent, references)
    const text = botGroupReplyDraft(author.id, body, topic, members)
    // Resolve badge names exactly as the group's reply picker does, including in the user's note.
    const routing = officeRouting(directory, group, row.room, members)
    const addressed = addressedGroupDraft(topic, members, text, undefined, routing)
    if (!addressed || botGroupSingleRecipient(addressed, topic, members) !== author.id) {
      throw new Error('无法只点名原作者，请核对同名成员和意见中的点名。')
    }
    return { group, text, images }
  })
}
