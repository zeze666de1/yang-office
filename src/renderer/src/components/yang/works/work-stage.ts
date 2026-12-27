import { requiresEngineer } from './brief'
import type { WorkOrder, WorkStatus } from './model'
import { sourceOnly } from './repair-approval'
import { wiringCrew } from './wiring-evidence'

export function latestDecision(order: WorkOrder) {
  const posted = order.posted
  if (!posted || posted.recipient !== 'manager') {
    return
  }
  const decisions = order.receipts
    .filter(
      (r) =>
        r.role === 'manager' &&
        r.action !== 'note' &&
        r.botId === posted.botId &&
        r.revision === order.revision &&
        r.sessionId === posted.sessionId &&
        r.sequence !== undefined &&
        r.sequence >= posted.sequence
    )
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
  const first = decisions[0]
  if (
    first?.operationId === posted.operationId &&
    first.sequence === posted.sequence &&
    first.action !== 'blocked'
  ) {
    return decisions.at(-1)
  }
  return undefined
}

export function decisionFor(order: WorkOrder) {
  return latestDecision(order)?.action
}

export function canBuild(order: WorkOrder) {
  const decision = latestDecision(order)
  if (!decision || order.owner === 'decline') {
    return false
  }
  if (order.intent === 'structure') {
    return (
      decision.action === 'escalate' &&
      order.owner === 'agree' &&
      order.ownerDecisionId === decision.operationId
    )
  }
  return decision.action === 'approve'
}

export function productionOf(order: WorkOrder) {
  if (order.intent !== 'expand' || !canBuild(order)) {
    return
  }
  const receipts = order.receipts.filter(
    (r) =>
      r.revision === order.revision &&
      r.action !== 'note' &&
      r.botId !== order.target.botId &&
      !!r.sessionId &&
      r.sequence !== undefined &&
      !!order.posted &&
      r.sequence > order.posted.sequence
  )
  const design = receipts.findLast((r) => r.role === 'design')
  const production = receipts.findLast((r) => r.role === 'production')
  const engineer = receipts.findLast((r) => r.role === 'engineering')
  const link = order.continuation
  // Losing either post on a partial or conflicting read cannot revive the
  // installer’s earlier acceptance. Only the linked fresh turn can resume it.
  if (
    link &&
    (!link.operationId ||
      engineer?.operationId !== link.operationId ||
      engineer.sequence !== link.sequence ||
      engineer.botId !== link.botId ||
      engineer.sessionId !== link.sessionId ||
      latestDecision(order)?.operationId !== link.approvalId ||
      production?.deliveryIds.length !== 1 ||
      production.deliveryIds[0] !== link.deliveryId ||
      !receipts.some((r) => r.action === 'blocked' && r.operationId === link.stopId))
  ) {
    return
  }
  if (
    design?.action === 'deliver' &&
    production?.action === 'deliver' &&
    production.deliveryIds.length &&
    engineer?.action === 'build' &&
    new Set([design.botId, production.botId, engineer.botId]).size === 3
  ) {
    return production
  }
  return undefined
}

export function handoff(order: WorkOrder) {
  return canBuild(order) && wiringCrew(order)?.action === 'build'
}

export function latestRepair(order: WorkOrder) {
  if (order.target.kind !== 'software' || !canBuild(order)) {
    return
  }
  const receipt = order.receipts.findLast(
    (r) => r.role === 'engineering' && r.revision === order.revision && r.action !== 'note'
  )
  if (
    receipt?.action === 'deliver' &&
    receipt.sessionId &&
    receipt.sequence !== undefined &&
    order.posted &&
    receipt.sequence > order.posted.sequence
  ) {
    return receipt
  }
  return undefined
}

export function currentRepairProof(order: WorkOrder) {
  const proof = order.repairEvidence
  const latest = latestRepair(order)
  return (
    !!proof &&
    !!latest &&
    (!sourceOnly(order) || proof.stage === 'source') &&
    proof.operationId === latest.operationId &&
    latest.deliveryIds.includes(proof.deliveryId)
  )
}

export function workStage(order: WorkOrder): WorkStatus {
  if (order.installation && order.target.kind !== 'software') {
    return order.status
  }
  const decision = decisionFor(order)
  if (decision === 'decline' || order.owner === 'decline') {
    return 'declined'
  }
  if (order.intent === 'structure' && decision === 'escalate' && !canBuild(order)) {
    return 'owner'
  }
  if (requiresEngineer(order) && !canBuild(order)) {
    if (order.receipts.some((r) => r.role === 'manager' && r.action === 'blocked')) {
      return 'blocked'
    }
    return !order.posted ? 'draft' : order.receipts.length ? 'review' : 'sent'
  }
  if (order.target.kind === 'tool') {
    return handoff(order) ? 'ready' : wiringCrew(order) ? 'making' : 'approved'
  }
  const repair = order.repairEvidence
  if (order.target.kind === 'software' && repair) {
    if (!currentRepairProof(order)) {
      return latestRepair(order) ? 'making' : 'blocked'
    }
    if (
      order.installation?.kind === 'repair' &&
      order.installation.deliveryId === repair.deliveryId
    ) {
      return order.checked ? 'complete' : 'testing'
    }
    return repair.stage && repair.stage !== 'release' ? 'making' : 'pendingInstall'
  }
  if (
    (order.intent === 'expand' || order.target.kind === 'software') &&
    order.receipts.some((r) => r.role !== 'manager')
  ) {
    return 'making'
  }
  if (order.receipts.some((r) => r.action === 'deliver' && r.deliveryIds.length)) {
    return 'ready'
  }
  if (order.receipts.some((r) => r.role !== 'manager')) {
    return 'making'
  }
  return canBuild(order) ? 'approved' : order.posted ? 'making' : 'draft'
}
