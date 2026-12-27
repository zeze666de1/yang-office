import { botGroupPeerLine } from '../../../../../shared/bots/bot-group-peer-line'
import { normalizeRuntimePathForComparison as pathKey } from '../../../../../shared/file-access/cross-platform-path'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { deliveryLinks } from '../../../../../shared/yang-delivery-links'
import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { hasDecisionText, repairReply } from './decision'
import type { WorkReceipt } from './model'
import { canReadReceipt, originalFiles, receiptTarget } from './receipt-origin'
import { identifiedTurn, receivedQuestion, silentMail } from './wiring-evidence'

function reads({ post, turn }: SessionRow, peer: SessionRow) {
  return (
    identifiedTurn(turn) &&
    turn.mailbox &&
    post.author.kind === 'bot' &&
    post.author.id === turn.botId &&
    post.answeredBy?.id === peer.turn.botId &&
    !post.requester &&
    !turn.answer &&
    !turn.continuedBy &&
    !turn.openerKeepsTurn &&
    !turn.handedOff?.length
  )
}

function references(row: SessionRow, file: Delivery) {
  const links = deliveryLinks(row.turn).filter((link) => /\.json$/i.test(link.path))
  return links.length === 1 && pathKey(links[0].path) === pathKey(file.original)
}

const returned = /退件|退回|拒收|返工|未通过|不通过|不合格/
const unreleased = /^(?:尚|仍)?未(?:安装|发布|部署|上线)(?:[或和、](?:安装|发布|部署|上线))*$/

function statements(row: SessionRow) {
  const text = row.turn.reply
  if (
    !text ||
    hasDecisionText(text) ||
    returned.test(text) ||
    repairReply(text, false) === 'blocked'
  ) {
    return []
  }
  // A closing bold marker can separate the sentence end from its display suffix.
  return text
    .replace(/\*\*/g, '')
    .replace(/([。！!])（推理模型[：:][\w.-]+）/g, '$1')
    .replace(/\[[^\]\n]*\]\([^)]+\)/g, '')
    .split(/[。！!，,；;\r\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^[·\s]+$/.test(s))
}

function assignsTrial(row: SessionRow, name: string) {
  const lines = statements(row)
  const checked =
    /^已(?:核对|核实|核收|收到)(?:源码|源代码)(?:修复|修订)?(?:原件|交件)(?:[和及与][一二三四五六七八九十\d]*档?复测证据)?$/
  const assigned = (s: string) => {
    const task = s.replace(/^(?:现|已)?(?:由|交给?|安排)/, '')
    return (
      task.startsWith(name) &&
      /^(?:独立)?(?:试用|复试|复测)(?:同一|原|该)?(?:工作|隔离)副本$/.test(task.slice(name.length))
    )
  }
  return (
    lines.some((s) => checked.test(s)) &&
    lines.some(assigned) &&
    lines.every((s) => checked.test(s) || assigned(s) || unreleased.test(s))
  )
}

// A pending card is a status only inside a report of a completed copy trial
// referring to the very same source file. It never settles the card or the trial.
function reportsTrial(row: SessionRow, file: Delivery) {
  const lines = statements(row)
  const passed =
    /^(?:[\w.-]+\s+)?(?:工作|隔离)副本(?:修复[及与和])?(?:使用部门)?(?:双倍率|多倍率)?(?:试用|复测|复试)均?已?通过$/
  const source = /^(?:按|以)(?:源码|源代码)(?:阶段)?(?:交付|交件|提交)$/
  const facts = [
    passed,
    source,
    unreleased,
    /^(?:原单|本单|工单)仍?待核$/,
    /^(?:已核实)?(?:原?交件|请示|完整程序|原用户现场|现场|[和及与、])+(?:均|尚|仍)?未(?:操作|复验|复测|验收)$/,
    /^不代(?:替)?(?:本人|用户)验收$/
  ]
  return (
    !row.turn.mailed?.length &&
    references(row, file) &&
    lines.some((s) => passed.test(s)) &&
    lines.some((s) => source.test(s)) &&
    lines.every((s) => facts.some((fact) => fact.test(s)))
  )
}

// Only annotate the manager's two reads. A subsequent manager or engineering
// turn ends the search, so a replacement or return cannot reuse an older file.
export function noteRepairTrial(
  company: Company,
  rows: SessionRow[],
  receipts: WorkReceipt[],
  deliveries: readonly Delivery[],
  sameEngineer: (row: SessionRow) => boolean
) {
  const next = (after: number) =>
    receipts.findIndex((r, i) => i > after && (r.role === 'manager' || r.role === 'engineering'))
  for (const [i, delivery] of receipts.entries()) {
    if (delivery.role !== 'engineering' || delivery.action !== 'deliver') {
      continue
    }
    const engineer = rows[i]
    const request = next(i)
    if (
      !sameEngineer(engineer) ||
      engineer.post.author.kind !== 'bot' ||
      engineer.post.author.id !== engineer.turn.botId ||
      // Room pages strip the internal mailFollowUp flag. Use the native line kind
      // together with the original mailbox operation, not the displayed caption.
      botGroupPeerLine(engineer.post).kind !== 'followed' ||
      !engineer.turn.mailbox ||
      engineer.post.fromReports ||
      engineer.post.mentioned ||
      engineer.post.triggeredBy ||
      !engineer.turn.answer ||
      returned.test(engineer.turn.answer) ||
      receipts[request]?.role !== 'manager' ||
      receipts[request].action !== 'review' ||
      !reads(rows[request], engineer)
    ) {
      continue
    }
    const files = originalFiles(delivery, engineer, deliveries).filter((f) =>
      /\.json$/i.test(f.filename)
    )
    const ask = rows[request]
    const end = next(request)
    const peers = rows
      .slice(request + 1, end < 0 ? undefined : end)
      .filter((r) => receivedQuestion(ask, r))
    const peer = peers[0]
    const group = company.groups.find((g) => g.id === ask.post.groupId)
    if (
      files.length !== 1 ||
      files[0].integrity === 'changed' ||
      !references(engineer, files[0]) ||
      !group ||
      peers.length !== 1 ||
      !canReadReceipt(group, company.directory, receiptTarget(peer)) ||
      !identifiedTurn(peer.turn) ||
      !peer.turn.answer?.trim() ||
      returned.test(peer.turn.answer) ||
      repairReply(peer.turn.answer, false) === 'blocked' ||
      !peer.turn.botName ||
      company.people.some(
        (p) =>
          p.id !== peer.turn.botId &&
          (p.name === peer.turn.botName || p.nativeName === peer.turn.botName)
      ) ||
      !assignsTrial(ask, peer.turn.botName)
    ) {
      continue
    }
    receipts[request] = { ...receipts[request], action: 'note' }
    const read = rows[end]
    if (
      receipts[end]?.role === 'manager' &&
      receipts[end].action === 'review' &&
      reads(read, peer) &&
      (silentMail(read.post, read.turn) || reportsTrial(read, files[0]))
    ) {
      receipts[end] = { ...receipts[end], action: 'note' }
    }
  }
}
