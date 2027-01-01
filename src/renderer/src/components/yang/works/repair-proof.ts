import { z } from 'zod'
import { compareAppVersions } from '../../../../../shared/app-lifecycle/identity/app-version'
import {
  getVersionChannel,
  normalizeTagToVersion
} from '../../../../../shared/updater/release-channel'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { updateDesk } from '../chat/inbox-store'
import { canBuild, currentRepairProof, latestDecision, latestRepair } from './dispatch'
import { permitsProof, repairScope } from './repair-scope'
import type { WorkOrder, WorkReceipt } from './model'
import type { Build } from './runtime'

export type Proof = NonNullable<WorkOrder['repairEvidence']>
const detail = z.string().trim().min(2).max(2000)
const correction = z.object({
  orderId: detail,
  revision: z.number().int().positive(),
  affectedVersion: detail,
  stage: z.enum(['source', 'candidate', 'release']).default('release'),
  version: detail.optional(),
  reproduction: detail,
  change: detail,
  rollback: detail,
  test: detail,
  result: detail.optional()
})

export function proofLabel(proof: Proof) {
  if (proof.stage === 'source') {
    return '源码修订 · 尚无正式包'
  }
  return [proof.stage === 'candidate' ? '候选包' : '正式包', proof.version].join(' · ')
}

export function installedProof(proof: Proof, running?: Build) {
  return (
    (!proof.stage || proof.stage === 'release') &&
    running?.kind === 'stable' &&
    proof.version === running.version
  )
}

// A later candidate can be observed without claiming it contains this fix.
export function candidateTrial(order: WorkOrder, running?: Build) {
  const proof = order.repairEvidence
  if (
    proof?.stage !== 'candidate' ||
    !proof.version ||
    !proof.sha256 ||
    running?.kind !== 'candidate' ||
    compareAppVersions(running.version, proof.version) < 0 ||
    order.installation ||
    order.checked ||
    repairScope(order) !== 'candidate' ||
    !latestDecision(order)?.candidateTrial ||
    !currentRepairProof(order)
  ) {
    return
  }
  return {
    deliveryId: proof.deliveryId,
    operationId: proof.operationId,
    sha256: proof.sha256,
    version: proof.version,
    running
  }
}

export function observeCandidate(
  order: WorkOrder,
  trial: ReturnType<typeof candidateTrial>,
  proof: Proof,
  running: Build | undefined,
  note: string,
  reproduced: boolean
): Partial<WorkOrder> {
  const current = candidateTrial(order, running)
  if (
    !trial ||
    !current ||
    !note.trim() ||
    proof.stage !== 'candidate' ||
    [trial, current].some(
      (entry) =>
        entry.running.version !== running?.version ||
        entry.deliveryId !== proof.deliveryId ||
        entry.operationId !== proof.operationId ||
        entry.version !== proof.version ||
        entry.sha256 !== proof.sha256
    )
  ) {
    throw new Error('请核对候选包、原留版和试用记录，原记录未改动。')
  }
  return {
    repairObservations: [
      ...(order.repairObservations ?? []),
      { ...current, at: Date.now(), note: note.trim(), reproduced }
    ]
  }
}

function sourceFile(files: Delivery[], room: string, receipt: WorkReceipt, id: string) {
  return files.find(
    (f) =>
      f.id === id &&
      f.room === room &&
      /\.json$/i.test(f.filename) &&
      f.person === receipt.botId &&
      f.operation === receipt.operationId
  )
}

function parseCorrection(order: WorkOrder, reported: Build, raw: string) {
  let parsed
  try {
    parsed = correction.safeParse(JSON.parse(raw))
  } catch {
    return
  }
  if (!parsed.success) {
    return
  }
  const data = parsed.data
  if (
    data.orderId !== order.id ||
    data.revision !== order.revision ||
    normalizeTagToVersion(data.affectedVersion) !== reported.version
  ) {
    return
  }
  const version = data.version && normalizeTagToVersion(data.version)
  const channel = version && getVersionChannel(version)
  if (data.stage === 'source') {
    if (data.version) {
      return
    }
  } else if (
    !version ||
    !channel ||
    (channel === 'stable') !== (data.stage === 'release') ||
    !getVersionChannel(reported.version) ||
    compareAppVersions(version, reported.version) <= 0
  ) {
    return
  }
  const { stage, reproduction, change, rollback, test, result } = data
  return { stage, version, reproduction, change, rollback, test, result }
}

export async function repairProofs(order: WorkOrder, files: Delivery[]): Promise<Proof[]> {
  const reported = order.reportedBuild
  const channel = order.posted?.threadId ?? order.posted?.groupId
  if (!reported || !channel || reported.kind === 'unknown' || !canBuild(order)) {
    throw new Error('先核实报修环境及本版工程决定。')
  }
  const receipt = latestRepair(order)
  if (!receipt) {
    throw new Error('未核实最新交件，保留旧版证据。请工程经办人在原话题确认本单修复留版。')
  }
  const proofs: Proof[] = []
  for (const id of receipt.deliveryIds) {
    const row = sourceFile(files, channel, receipt, id)
    if (!row) {
      continue
    }
    const rows = await updateDesk({ action: 'preview', id, textInRoom: channel })
    const copy = rows.find(
      (f) =>
        f.room === channel &&
        f.id === id &&
        f.person === receipt.botId &&
        f.operation === receipt.operationId &&
        f.integrity === 'verified' &&
        (!row.sha256 || row.sha256 === f.sha256)
    )
    if (!copy?.previewText) {
      // An unavailable original must not silently turn a multiple choice into a single match.
      throw new Error('本回合有工程原件暂时无法核验，原记录不动。请重新核对留版。')
    }
    const data = parseCorrection(order, reported, copy.previewText)
    if (data) {
      proofs.push({
        ...data,
        deliveryId: id,
        operationId: receipt.operationId,
        sha256: copy.sha256 ?? undefined
      })
    }
  }
  if (
    proofs.length === 0 ||
    (proofs.length > 1 && !proofs.every((p) => p.stage === 'source' && p.sha256))
  ) {
    throw new Error('未找到唯一对应本单、本版和原报修版本的修复记录，请工程核对最新交件。')
  }
  if (!permitsProof(order, proofs[0].stage)) {
    throw new Error('这份留版超出本版副本核修范围，请核对原批复。')
  }
  return proofs
}

export function selectRepairProof(proofs: Proof[], chosen?: Proof) {
  if (chosen) {
    const found = proofs.find(
      (p) =>
        p.stage === 'source' &&
        chosen.stage === 'source' &&
        p.deliveryId === chosen.deliveryId &&
        p.operationId === chosen.operationId &&
        p.sha256 &&
        p.sha256 === chosen.sha256
    )
    if (!found) {
      throw new Error('所选源码留版或工程回合有变化，请重新核对原件。')
    }
    return found
  }
  if (proofs.length !== 1) {
    throw new Error('同一回合有多份源码留版，请先选择本次要核对的原件。')
  }
  return proofs[0]
}

export async function repairFile(order: WorkOrder, files: Delivery[]): Promise<Proof> {
  return selectRepairProof(await repairProofs(order, files))
}

export function repairUpdates(order: WorkOrder, proof: Proof, build?: Build): Partial<WorkOrder> {
  if (!permitsProof(order, proof.stage)) {
    throw new Error('当前批复仅限副本核修，未登记安装。')
  }
  const live = installedProof(proof, build)
  const previous = order.repairEvidence
  const replaced =
    previous &&
    (previous.deliveryId !== proof.deliveryId ||
      previous.operationId !== proof.operationId ||
      (!!order.installation && !live))
  const repairHistory = replaced
    ? [
        ...(order.repairHistory ?? []),
        {
          at: Date.now(),
          evidence: previous,
          checked: order.checked,
          installation: order.installation
        }
      ]
    : order.repairHistory
  const released = proof.stage === 'release' || !proof.stage
  return {
    repairEvidence: proof,
    repairHistory,
    checked: undefined,
    status: live ? 'testing' : released ? 'pendingInstall' : 'making',
    installation: live
      ? {
          revision: order.revision,
          kind: 'repair',
          version: proof.version,
          deliveryId: proof.deliveryId,
          note: proof.change,
          at: Date.now(),
          saved: order.revision,
          roomId: order.target.roomId,
          personId: order.target.botId,
          instanceIds: order.target.instanceId ? [order.target.instanceId] : []
        }
      : undefined
  }
}
