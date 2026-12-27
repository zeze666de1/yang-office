import type { Company } from '../company/roster'
import type { SessionRow } from '../workshop/history'
import { staffLabel } from './identity'
import { workTag, type WorkOrder } from './model'
import { directQuestion } from './repair-approval'
import { identifiedTurn } from './wiring-evidence'

export function uniqueSeatName(order: WorkOrder, company: Company, name: string) {
  const matches = company.people.filter(
    (p) => p.nativeName?.endsWith(name) || p.name.endsWith(name)
  )
  return matches.length === 1 && matches[0].id === order.target.botId
}

export function beneficiaryNames(order: WorkOrder, company: Company) {
  const person = company.people.find((p) => p.id === order.target.botId)
  const expand = order.intent === 'expand'
  const beneficiary = new Set<string>()
  if (person) {
    const labels = [person.nativeName || person.name, person.name, staffLabel(company, person.id)]
    for (const label of labels) {
      if (
        label &&
        company.people.every(
          (p) => p.id === person.id || (p.nativeName !== label && p.name !== label)
        )
      ) {
        beneficiary.add(label)
      }
    }
    // A role-prefixed name may be shortened in replies. Only accept an unambiguous name
    // already used for the same person in the owner's request.
    if (expand) {
      const requests = order.description.matchAll(
        /(?:为|给|替)([\p{L}]{2,12}?)(?=补|增设|新增|安排|加|申请)/gu
      )
      for (const [, name] of requests) {
        if (uniqueSeatName(order, company, name)) {
          beneficiary.add(name)
        }
      }
    }
  }
  return beneficiary
}

// An owner clarification has its own native post. Only link it to the named designer's
// existing answer. Neither this owner post nor its reply can grant a manager decision.
export function designCheck(order: WorkOrder, row: SessionRow, chain: SessionRow[]) {
  const { post, turn } = row
  const origin = order.posted
  if (
    order.intent !== 'expand' ||
    order.target.kind !== 'seat' ||
    !origin ||
    post.author.kind !== 'owner' ||
    post.id === origin.postId ||
    post.rootRequestId ||
    post.turns.length !== 1 ||
    turn.botId === origin.botId ||
    turn.botId === order.target.botId ||
    !post.text.startsWith(`@${turn.botName} ${workTag(order)} `)
  ) {
    return false
  }
  const prior = chain.findLast((r) => r.turn.botId === turn.botId)
  const manager =
    prior &&
    chain.findLast(
      (r) =>
        r.post.sequence < prior.post.sequence &&
        r.turn.botId === origin.botId &&
        r.turn.sessionId === origin.sessionId
    )
  if (
    !prior ||
    !manager ||
    !directQuestion(manager, prior) ||
    prior.turn.sessionId !== turn.sessionId ||
    prior.post.sequence >= post.sequence ||
    prior.turn.operationId === turn.operationId ||
    /撤回选型|取消选型|不同意|拒绝|作废|违反|不(?:能|予|再)(?:采用|选用|使用)/.test(
      prior.answer ?? ''
    ) ||
    !/^(?:选用|采用|沿用)(?:现有|原有|标准)桌椅(?:\s|[。，]|$)/.test(prior.answer?.trim() ?? '')
  ) {
    return false
  }
  const anchor = `【核对选型 ${origin.postId}·${prior.turn.operationId}】`
  return (
    post.text.split('\n\n本群项目目录')[0].trimEnd().endsWith(anchor) &&
    post.text.split('【核对选型 ').length === 2 &&
    post.text.split('【工务单 ').length === 2
  )
}

export function confirmedSelection(order: WorkOrder, row: SessionRow) {
  const { turn } = row
  const { roomId, version, label } = order.target
  if (
    !roomId ||
    !version ||
    !identifiedTurn(turn) ||
    !turn.reply ||
    turn.answer ||
    turn.mailed?.length ||
    turn.handedOff?.length ||
    turn.continuedBy ||
    turn.openerKeepsTurn
  ) {
    return false
  }
  const title = label.split(' · ')[0]
  const fields = new Set<string>()
  for (const part of turn.reply.replace(/[*\x60]/g, '').split(/[\n。；;]+/)) {
    const line = part.replace(/^\s*[-•]?\s*/, '').replace(/\s+/g, '')
    if (!line) {
      continue
    }
    const revision =
      /^(?:工务单|工单)(?:修订)?[：:]第?(\d+)(?:次修订|版)?(?:[（(]revision(\d+)[）)])?$/i.exec(
        line
      )
    if (
      revision &&
      !fields.has('revision') &&
      Number(revision[1]) === order.revision &&
      (!revision[2] || Number(revision[2]) === order.revision)
    ) {
      fields.add('revision')
    } else if (
      !fields.has('layout') &&
      [roomId, title + roomId].some(
        (place) =>
          line === `房间布置：${place}第${version}版` || line === `房间布置:${place}第${version}版`
      )
    ) {
      fields.add('layout')
    } else if (
      !fields.has('selection') &&
      !/[不未无勿暂拒停禁撤]/.test(line) &&
      /^(?:桌椅选型|选型)[：:](?:选用|采用|沿用)(?:现有|原有|标准)桌椅(?:[，,]desk(?:\p{Script=Han}{0,4}桌)?(?:和|、|与)chair(?:\p{Script=Han}{0,4}椅)?)?(?:[，,]沿用(?:现有|原有)坐起动作)?$/u.test(
        line
      )
    ) {
      fields.add('selection')
    } else if (
      !/^(?:[“「](?:原单|工单|工务单)第\d+版[”」])?(?:是我)?(?:表述有误|写错了|有误)(?:[，,]更正如下)?$/.test(
        line
      ) &&
      line !== `第${version}版指房间布置` &&
      !/^(?:现场|实际|现场实际)(?:适配|试用|安装)(?:尚未验证|未验证|待验证|待核实)$/.test(line)
    ) {
      return false
    }
  }
  return fields.size === 3
}

// Confirm a native asker -> peer -> asker cycle before interpreting progress.
// A mere mention, pasted file or free-standing summary is not a handoff.
export function peerUpdate(row: SessionRow, rows: SessionRow[]) {
  const { post, turn } = row
  const peer = post.answeredBy?.id
  if (
    !peer ||
    !turn.mailbox ||
    !identifiedTurn(turn) ||
    post.requester ||
    post.author.kind !== 'bot' ||
    post.author.id !== turn.botId ||
    turn.answer ||
    post.fromReports ||
    post.fromItems ||
    post.mentioned
  ) {
    return false
  }
  const answer = rows.findLast((r) => r.post.sequence < post.sequence && r.turn.botId === peer)
  const ask =
    answer &&
    rows.findLast(
      (r) =>
        r.post.sequence < answer.post.sequence &&
        r.turn.botId === turn.botId &&
        r.turn.sessionId === turn.sessionId
    )
  return (
    !!ask &&
    !!answer?.turn.answer?.trim() &&
    directQuestion(ask, answer) &&
    !rows.some(
      (r) =>
        r.post.sequence > answer.post.sequence &&
        r.post.sequence < post.sequence &&
        r.turn.botId === turn.botId &&
        r.post.answeredBy?.id === peer
    )
  )
}
