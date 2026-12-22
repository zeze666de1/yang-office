import { readHostBots, openBotChat } from '@/lib/bot-catalog'
import { readBotHostState } from '@/lib/bot-catalog-snapshot'
import { load } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { readNativeChatReplyTarget } from '@/components/native-chat/composer/reply/native-chat-reply-target'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { hydrateNativeChatComposerDrafts } from '@/components/native-chat/drafts/native-chat-composer-draft-load'
import { appendNativeChatDraftCache } from '@/components/native-chat/drafts/native-chat-draft-views'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { Bot } from '../../../../../shared/bot-types'
import {
  botGroupReplyDraft,
  botGroupSingleRecipient
} from '../../../../../shared/bots/bot-group-mentions'
import { projectOf } from '../../../../../shared/yang-company/directory'
import { prepareGroupDraft } from '../company/project-draft'
import type { Workshop } from './use-workshop'
import { trialTag, type WorkshopItem } from './history'

export type Intent = 'try' | 'lend' | 'design' | 'play'

export function assignment(item: WorkshopItem, intent: Intent, subject: string) {
  const reference = `「${item.title}」`
  const source = item.report
    ? `参考总办群第 ${item.report.post.sequence} 条的回帖，先核对原件、版本和限制。`
    : ''
  if (intent === 'design' || intent === 'play') {
    const wish =
      intent === 'design'
        ? '向品牌与空间部门提议一套专属形象和操作反馈，说明在工位上怎样辨认。'
        : '向数智工程部门提议一种能省步骤的新用法，先查现成做法，与使用部门约定试法。'
    return [
      `结合你手头的工作，想想${reference}在哪一步最有用。${wish}`,
      source,
      subject,
      '把理由、样例和适用范围回给原经办人。若需改动工位或接线，由总经理统筹工务。本次只提议，不动配置。'
    ]
      .filter(Boolean)
      .join('\n')
  }
  return [
    `${trialTag(item)} ${intent === 'lend' ? '借用' : '试用'}${item.kind}${reference}。${source}`,
    subject,
    '先查使用范围和上次失败原因。条件没变就说明卡点，别重复跑。',
    '只用已获准的副本，对比现有做法和这件工具的结果。不要安装、改配置、对外发送或覆盖原件。',
    '回传实际调用、样件链接、差异和限制。没能试或不合用也请直说。'
  ]
    .filter(Boolean)
    .join('\n')
}

export async function directDraft(bot: Bot, text: string, signal: AbortSignal) {
  const session = bot.chatSessionId ?? (await openBotChat(bot))
  signal.throwIfAborted()
  await hydrateNativeChatComposerDrafts()
  signal.throwIfAborted()
  const live = readHostBots(bot.hostId).find((b) => b.id === bot.id)
  if (
    !live ||
    live.paused ||
    live.agent !== bot.agent ||
    live.chatSessionId !== session ||
    live.folderWorkspaceId !== bot.folderWorkspaceId ||
    readBotHostState(bot.hostId) !== 'live'
  ) {
    throw new Error('员工主会话有变化，请重新选人。')
  }
  if (!load.hydrated || load.gaveUp) {
    throw new Error('草稿尚未恢复，请先核对单聊。')
  }
  const scope = structuredAgentSessionDraftScopeKey(session)
  const draft = readNativeChatComposerDraft(scope)
  if (
    draft.text.trim() ||
    draft.images.length ||
    draft.targetSelection ||
    Object.keys(draft.pastedTextFiles ?? {}).length ||
    readNativeChatReplyTarget(scope)
  ) {
    throw new Error('单聊里已有草稿或附件，已保留。请先到单聊处理。')
  }
  const saved = appendNativeChatDraftCache(scope, text, {
    executionHostId: bot.hostId,
    workspaceId: folderWorkspaceKey(bot.folderWorkspaceId)
  })
  if (!saved || readNativeChatComposerDraft(scope).text.trim() !== text.trim()) {
    throw new Error('草稿写入未确认，请到原单聊查看。')
  }
}

export async function commission(
  store: Pick<Workshop, 'company' | 'room' | 'threadId'>,
  recipient: Bot,
  direct: boolean,
  text: string,
  signal: AbortSignal
) {
  const { room, threadId, company } = store
  if (company.state !== 'ready' || recipient.paused) {
    throw new Error('主机或员工暂不可用。')
  }
  if (direct) {
    return directDraft(recipient, text, signal)
  }
  if (!room || company.problem) {
    throw new Error('请先核对选定的原群和员工名册。')
  }
  const brief = botGroupReplyDraft(recipient.id, text, room, company.bots)
  if (botGroupSingleRecipient(brief, room, company.bots) !== recipient.id) {
    throw new Error('无法唯一点名这位经办人，请核对姓名和材料中的提及。')
  }
  await prepareGroupDraft(
    {
      room,
      threadId,
      directory: company.directory,
      kind: 'work',
      expectedLeadId: recipient.id,
      peer: null,
      project: { ...projectOf(company.directory, room), brief, due: '', acceptance: '' }
    },
    signal
  )
}
