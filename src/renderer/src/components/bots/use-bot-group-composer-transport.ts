// The group composer's structured transport: routes sends and attachment uploads to the room's host
// using a stable member session id, and falls back to text-only on older paired servers.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import { BOTS_GROUP_ATTACHMENTS_RUNTIME_CAPABILITY } from '../../../../shared/bot-runtime-capabilities'
import type { Bot } from '../../../../shared/bot-types'
import { botFailure, botFailureText } from '../../../../shared/bots/bot-failure-copy'
import type { BotGroup, BotGroupMessage } from '../../../../shared/bots/bot-group'
import {
  discardBotItemPendingUpload,
  prepareBotItemPendingUpload,
  registerBotItemPendingUpload,
  releaseBotItemPendingUpload
} from '../../../../shared/bots/bot-item-pending-comment-uploads'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { NativeChatStructuredComposerTransport } from '../native-chat/composer/submit/native-chat-structured-composer-transport'
import { useNativeChatHostOutageTexts } from '../native-chat/host-access/use-native-chat-host-send-gate'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '../native-chat/drafts/native-chat-draft-scope'
import { botErrorText } from './bot-presentation'
import {
  addressedGroupDraft,
  groupPost,
  NO_ROOM_OPTIONS,
  type BotGroupRoomTools,
  type RoomRouting
} from './bot-group-room-tools'
import type { BotGroupSession } from './BotGroupSessionReader'
import { useBotHostLabel } from './use-bot-host-label'
import {
  type BotGroupPendingPost,
  type PendingUploadControl,
  settlePendingDecision
} from './bot-group-pending-post'

export function useBotGroupComposerTransport(props: {
  roomId: string
  threadId: string | undefined
  followUps?: 'queue' | 'steer'
  routing?: RoomRouting
  room?: Pick<BotGroupRoomTools, 'messages' | 'sessions'>
  recoverPost?: (messageId: string) => Promise<BotGroupMessage | undefined>
  group: BotGroup | undefined
  /** The room's members on its host, whom a quoted reply addresses. */
  bots: readonly Bot[]
  chosen: BotGroupSession | undefined
  onSent: (message: BotGroupMessage) => void
  onError: (error: string | null) => void
  onSubmitted?: () => void
}) {
  const { roomId, threadId, group, bots, chosen, onSent, onError, onSubmitted } = props
  const t = useTranslate()
  const defaultFollowUps = useAppStoreKey('settings', (settings) =>
    settings ? (settings.botFollowUps ?? 'steer') : undefined
  )
  const followUps = props.followUps ?? defaultFollowUps
  const [pendingPost, setPendingPost] = useState<BotGroupPendingPost | null>(null)
  const activeRef = useRef<PendingUploadControl | null>(null)
  const suppressNextSyntheticErrorRef = useRef(false)

  useEffect(() => {
    return () => {
      const active = activeRef.current
      activeRef.current = null
      setPendingPost(null)
      if (active) {
        discardBotItemPendingUpload(active.id)
        settlePendingDecision(active, 'discard')
      }
    }
  }, [roomId, threadId])

  const retryPendingPost = useCallback(() => {
    settlePendingDecision(activeRef.current, 'retry')
  }, [])

  const discardPendingPost = useCallback(() => {
    const active = activeRef.current
    if (active && !settlePendingDecision(active, 'discard')) {
      discardBotItemPendingUpload(active.id)
    }
  }, [])

  const setPendingIfActive = (messageId: string, next: BotGroupPendingPost | null): void => {
    if (activeRef.current?.id === messageId) {
      setPendingPost(next)
    }
  }

  const clearPending = (messageId: string): void => {
    if (activeRef.current?.id === messageId) {
      activeRef.current = null
      setPendingPost(null)
    }
  }

  const abortPending = (messageId: string): false => {
    discardBotItemPendingUpload(messageId)
    clearPending(messageId)
    suppressNextSyntheticErrorRef.current = true
    return false
  }

  const postToGroup = async (
    sendGroup: BotGroup,
    sendThreadId: string | undefined,
    messageId: string,
    text: string,
    images: readonly string[]
  ): Promise<boolean> => {
    type Sent = { message: BotGroupMessage }
    let message: BotGroupMessage | undefined
    let sent = false
    try {
      const body = props.routing ? await props.routing.prepare(sendGroup, text, props.room) : text
      if (activeRef.current?.id !== messageId) {
        return false
      }
      const post = groupPost(sendGroup, sendThreadId, messageId, body, images, followUps)
      sent = true
      message = (await callBotRpc<Sent>(sendGroup, 'bots.groups.send', post)).message
    } catch (error) {
      if (sent) {
        message = await props.recoverPost?.(messageId).catch(() => undefined)
      }
      if (!message || activeRef.current?.id !== messageId) {
        onError(botErrorText(error))
        return false
      }
    }
    onSent(message)
    onError(null)
    return true
  }

  const target = group ? botTarget(group) : null
  const runtimeEnvironmentId = target ? runtimeTargetEnvironmentId(target) : null
  const hostLabel = useBotHostLabel(group?.hostId ?? 'local')
  const remoteCapability = useStructuredAgentSessionHostCapabilityState(
    runtimeEnvironmentId !== null ? target : null,
    BOTS_GROUP_ATTACHMENTS_RUNTIME_CAPABILITY,
    true
  )
  // An unknown paired-host capability still blocks `images` until verified, but never blames host version.
  const hostTakesAttachments = runtimeEnvironmentId === null || remoteCapability === 'supported'
  const hostName = hostLabel ?? t('bots.items.comment.thisServer', 'This server')
  // The room host's outage holds Send, and its live row's words say why nothing attaches.
  const { sendBlockedReason: outageReason, noticeText } = useNativeChatHostOutageTexts(target)
  const attachmentBlockedNotice =
    noticeText ??
    (remoteCapability === 'unsupported'
      ? t(
          'bots.groups.attachmentsHostTooOld',
          '{{host}} needs an update to attach files in group chats.',
          { host: hostName }
        )
      : t(
          'bots.groups.attachmentsHostUnreachable',
          "Can't reach {{host}}. Check that it's online and connected, then try again.",
          { host: hostName }
        ))
  // Pick a stable member session so typing `@Bot` never changes the composer target mid-upload.
  const uploadSessionId = group?.members[0]?.sessionId ?? null
  const acceptsImages = Boolean(group && hostTakesAttachments && uploadSessionId)
  const sendOut = pendingPost !== null
  const sendBlockedReason =
    outageReason ??
    (sendOut
      ? t(
          'components.native-chat.composer.sendingPreviousMessage',
          'Sending your previous message…'
        )
      : null)

  const transport: NativeChatStructuredComposerTransport = {
    runtime: runtimeEnvironmentId ? 'remote' : 'local',
    sessionId: uploadSessionId ?? `${BOT_GROUP_DRAFT_SCOPE_PREFIX}${roomId}`,
    runtimeEnvironmentId,
    ...(runtimeEnvironmentId !== null && !hostTakesAttachments
      ? { sessionPending: true, sessionPendingNotice: attachmentBlockedNotice }
      : {}),
    capturePresentation: chosen?.capturePresentation ?? (() => () => true),
    addressReply: (text, botId) => {
      const sent = group ? addressedGroupDraft(group, bots, text, botId, props.routing) : text
      return sent === null
        ? { error: botFailureText(botFailure('groupMentionAmbiguous'), t) }
        : { text: sent }
    },
    acceptsImages,
    worktreeId: group && folderWorkspaceKey(group.folderWorkspaceId),
    optionsSurface: chosen?.optionSurface ?? NO_ROOM_OPTIONS,
    optionSnapshot: chosen?.optionSnapshot ?? [],
    sendOut,
    ...(sendBlockedReason !== null ? { sendBlockedReason } : {}),
    send: async (text, attachments, request) => {
      if (!group || activeRef.current !== null) {
        suppressNextSyntheticErrorRef.current = false
        return false
      }
      if (attachments.length > 0 && !hostTakesAttachments) {
        onError(attachmentBlockedNotice)
        suppressNextSyntheticErrorRef.current = true
        return false
      }
      suppressNextSyntheticErrorRef.current = false
      const messageId = createBrowserUuid()
      const images = attachments.map(({ path }) => path)
      const prepareAttachments = request?.prepareAttachments
      if (!prepareAttachments) {
        activeRef.current = { id: messageId, decide: null }
        setPendingPost({ id: messageId, text, images })
        const ok = await postToGroup(group, threadId, messageId, text, images)
        clearPending(messageId)
        if (!ok) {
          suppressNextSyntheticErrorRef.current = true
        }
        return ok
      }

      const sendGroup = group
      const sendThreadId = threadId
      registerBotItemPendingUpload(messageId, {
        prepare: async (controls) => {
          const prepared = await prepareAttachments(
            {
              text,
              attachments: attachments.map(({ path, previewUrl, connectionId }) => ({
                path,
                previewUri: previewUrl ?? '',
                ...(connectionId ? { connectionId } : {})
              }))
            },
            () => true,
            controls
          )
          return {
            text: prepared.text,
            paths: prepared.attachments?.map((attachment) => attachment.path) ?? []
          }
        },
        release: () => {}
      })
      activeRef.current = { id: messageId, decide: null }
      setPendingPost({ id: messageId, text, images, upload: 'uploading' })
      onSubmitted?.()

      while (true) {
        const outcome = await prepareBotItemPendingUpload(messageId)
        if (!outcome || outcome.status === 'discarded' || activeRef.current?.id !== messageId) {
          return abortPending(messageId)
        }
        if (outcome.status === 'prepared') {
          setPendingIfActive(messageId, {
            id: messageId,
            text: outcome.text,
            images: [...outcome.paths]
          })
          const ok = await postToGroup(
            sendGroup,
            sendThreadId,
            messageId,
            outcome.text,
            outcome.paths
          )
          if (!ok) {
            return abortPending(messageId)
          }
          request.onSettled?.('recorded')
          releaseBotItemPendingUpload(messageId)
          clearPending(messageId)
          return true
        }
        setPendingIfActive(messageId, {
          id: messageId,
          text,
          images,
          upload: 'failed',
          ...(outcome.status === 'stalled' ? { stalled: true as const } : {})
        })
        const choice = await new Promise<'retry' | 'discard'>((resolve) => {
          if (activeRef.current?.id !== messageId) {
            resolve('discard')
            return
          }
          activeRef.current.decide = resolve
        })
        if (choice === 'discard' || activeRef.current?.id !== messageId) {
          return abortPending(messageId)
        }
        setPendingIfActive(messageId, { id: messageId, text, images, upload: 'uploading' })
      }
    },
    dispatchCommand: async (text) =>
      text.startsWith('/')
        ? {
            handled: true,
            accepted: false,
            error: t(
              'bots.groups.useEachBotSNativeSessionForCommands',
              'Use each bot’s native session for commands.'
            )
          }
        : { handled: false, accepted: false, error: null },
    onError: (error) => {
      if (error !== null && suppressNextSyntheticErrorRef.current) {
        suppressNextSyntheticErrorRef.current = false
        return
      }
      suppressNextSyntheticErrorRef.current = false
      onError(error)
    }
  }

  return { transport, pendingPost, retryPendingPost, discardPendingPost }
}
