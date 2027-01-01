import { useMemo } from 'react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { openInOffice } from '../building/route'
import { currentSpace, spaceHistory } from '../space'
import { originalVersion } from './brief'
import { workTag, type WorkAssignment, type WorkOrder } from './model'
import { receiptRow } from './receipt-origin'
import { findPiece, visitSite } from './site'
import { useWorkOrders, worksEntry, worksForCompany } from './store'

type Source = { order: WorkOrder; revision: number; posted: WorkAssignment }

function newSeat({ target, intent }: WorkOrder) {
  return intent === 'expand' && target.kind === 'seat' && !target.instanceId
}

function matchesHandoff({ order, posted, revision }: Source, post: BotGroupMessage) {
  if (
    !newSeat(order) ||
    post.author.kind !== 'bot' ||
    post.automationRun ||
    post.fromItems ||
    post.fromReports ||
    post.rootRequestId !== posted.postId ||
    post.rootSequence !== posted.sequence ||
    post.sequence <= posted.sequence ||
    post.turns.length !== 1
  ) {
    return false
  }
  const turn = post.turns[0]
  if (turn.outcome !== 'success' || turn.error || turn.failure) {
    return false
  }
  const record = [order, ...order.history].find((r) => r.revision === revision)
  const receipts = record?.receipts.filter((r) => r.operationId === turn.operationId)
  const receipt = receipts?.length === 1 ? receipts[0] : undefined
  return (
    !!record &&
    receipt?.role === 'engineering' &&
    receipt.action === 'build' &&
    !!receiptRow(record, receipt, [
      { post, turn, room: post.threadId ?? post.groupId, answer: null }
    ])
  )
}

// Resolve the stored original, never a quotation in another message.
function matches(source: Source, message: BotGroupMessage, handoff?: BotGroupMessage) {
  const { order, revision, posted } = source
  const tag = workTag({ id: order.id, revision })
  const heading = message.text.split('\n', 1)[0]
  return (
    message.id === posted.postId &&
    message.sequence === posted.sequence &&
    message.groupId === posted.groupId &&
    message.threadId === posted.threadId &&
    message.author.kind === 'owner' &&
    !message.automationRun &&
    !message.triggeredBy &&
    !message.memorySource &&
    !message.rootRequestId &&
    !message.fromItems &&
    !message.fromReports &&
    (!handoff || matchesHandoff(source, handoff)) &&
    message.turns.some(
      (t) =>
        !t.revoked &&
        t.botId === posted.botId &&
        t.sessionId === posted.sessionId &&
        t.operationId === posted.operationId &&
        (heading.startsWith(`${tag} `) || heading.startsWith(`@${t.botName} ${tag} `))
    )
  )
}

function openSource(
  companyId: string,
  message: BotGroupMessage,
  source: Source,
  handoff?: BotGroupMessage
) {
  const { revision, order } = source
  try {
    const latest = worksForCompany(companyId).find((o) => o.id === order.id)
    const posted =
      latest && [latest, ...latest.history].find((r) => r.revision === revision)?.posted
    if (
      !latest ||
      !posted ||
      newSeat(latest) !== newSeat(order) ||
      !matches({ order: latest, posted, revision }, message, handoff)
    ) {
      return translate(
        'yangOffice.work.assignmentChanged',
        'The original assignment has changed. Check this message again.'
      )
    }
    const inOffice = useAppStore.getState().activeView === 'office'
    if (newSeat(latest)) {
      openInOffice({
        desk: 'company',
        entry: {
          ...worksEntry(order.id),
          workOrderRevision: revision,
          groupId: posted.threadId ?? posted.groupId
        }
      })
      if (!inOffice) {
        appStoreActions.setActiveView('office')
      }
      return undefined
    }
    const { target } = latest
    const here = findPiece(currentSpace(), target)
    const version = originalVersion(target)
    const header = message.text.split('\n', 3)
    if (
      spaceHistory().problem ||
      !here ||
      target.instanceId !== order.target.instanceId ||
      target.kindId !== order.target.kindId ||
      target.version !== order.target.version ||
      here.piece.kindId !== target.kindId ||
      !header.includes(`指定物件 ${here.piece.instanceId}`) ||
      (version && !header[1]?.split(' · ').includes(version))
    ) {
      openInOffice({ desk: 'company', entry: worksEntry(order.id) })
      if (!inOffice) {
        appStoreActions.setActiveView('office')
      }
      return translate(
        'yangOffice.work.itemUnavailable',
        'The item was put away or no longer matches the record. The original work order is open.'
      )
    }
    if (inOffice) {
      visitSite(here.room.id, here.piece.instanceId)
    } else {
      openInOffice({
        entry: worksEntry(order.id),
        workSite: { roomId: here.room.id, instanceId: here.piece.instanceId }
      })
      appStoreActions.setActiveView('office')
    }
  } catch {
    return translate(
      'yangOffice.work.recordChanged',
      'The company or work order has changed. Check the original group chat.'
    )
  }
  return undefined
}

export function useWorkPostLinks(roster: BotGroup, roomId: string) {
  const companyId = useAppStoreKey('activeOrcaProfileId')
  const orders = useWorkOrders()
  const groupId = roster.id
  const local =
    roster.hostId === 'local' &&
    !roster.remoteMembers?.length &&
    (roomId === groupId || !!roster.threads?.some((thread) => thread.id === roomId))
  return useMemo(() => {
    const posts = new Map<string, Source | null>()
    if (local && companyId) {
      for (const order of orders) {
        const { kind, instanceId, kindId } = order.target
        if (
          !newSeat(order) &&
          (!instanceId || !kindId || (kind !== 'furniture' && kind !== 'seat'))
        ) {
          continue
        }
        for (const { posted, revision } of [order, ...order.history]) {
          if (posted?.groupId === groupId && (posted.threadId ?? groupId) === roomId) {
            posts.set(posted.postId, posts.has(posted.postId) ? null : { order, posted, revision })
          }
        }
      }
    }
    return (message: BotGroupMessage, handoff?: BotGroupMessage) => {
      const source = posts.get(message.id)
      if (!companyId || !source || !matches(source, message, handoff)) {
        return undefined
      }
      return {
        orderId: source.order.id,
        revision: source.revision,
        label: source.order.target.label,
        seat: newSeat(source.order),
        open: () => openSource(companyId, message, source, handoff)
      }
    }
  }, [companyId, groupId, local, orders, roomId])
}
