import { describe, expect, it } from 'vitest'
import type { BotGroupMessage, BotGroupTurn } from '../../../../../shared/bots/bot-group'
import { BotGroupMessageSchema, BotGroupSchema } from '../../../../../shared/bots/bot-group-schema'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { emptyDirectory, officeRoster } from '../../../../../shared/yang-company/directory'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { Company } from '../company/roster'
import { roomRows } from '../workshop/history'
import {
  canBuild,
  currentRepairProof,
  latestDecision,
  latestRepair,
  observe,
  productionOf,
  workBrief,
  workStage
} from './dispatch'
import { recordOf, workOrder, workTag } from './model'
import { originalFiles, receiptRow, repairReview } from './receipt-origin'
import { directQuestion, sourceOnly } from './repair-approval'
import { candidateTrial, observeCandidate, repairUpdates } from './repair-proof'

const manager = { id: 'gm', name: '总经理' }
const works = { id: 'works', name: '工务总监' }
const design = { id: 'design', name: '品牌与空间总监' }
const bots = [manager, works, design].map((person) => makeTestBot(person))
const directory = emptyDirectory()
const company: Company = {
  directory,
  bots,
  groups: [],
  groupsLoaded: true,
  people: officeRoster(directory, bots, []),
  state: 'ready',
  problem: undefined
}
const order = workOrder.parse({
  id: 'repair',
  target: { id: 'visitor', kind: 'software', label: '来访提示' },
  intent: 'repair',
  description: '提示误标',
  revision: 1,
  scope: 'part',
  attachments: [],
  history: [],
  receipts: [],
  status: 'sent',
  createdAt: 1,
  updatedAt: 1,
  posted: {
    groupId: 'room',
    postId: 'p1',
    sequence: 1,
    botId: manager.id,
    sessionId: 's-gm',
    operationId: 'op1',
    recipient: 'manager'
  }
})

function post(
  sequence: number,
  person: typeof manager,
  turn: Partial<BotGroupTurn>,
  answeredBy?: typeof works
) {
  const root = sequence === 1
  return BotGroupMessageSchema.parse({
    id: `p${sequence}`,
    groupId: 'room',
    sequence,
    createdAt: sequence,
    author: root ? { kind: 'owner' } : { kind: 'bot', ...person },
    text: root ? workTag(order) : answeredBy ? 'read' : 'asked',
    rootRequestId: root ? undefined : 'p1',
    rootSequence: root ? undefined : 1,
    requester: root || answeredBy ? undefined : manager,
    answeredBy,
    turns: [
      {
        botId: person.id,
        botName: person.name,
        avatar: null,
        agent: 'codex',
        sessionId: `s-${person.id}`,
        operationId: `op${sequence}`,
        mailbox: root ? undefined : true,
        ...turn
      }
    ]
  })
}

const annotation = ['（推理模型', 'sample-1）'].join('：')
const task =
  '已交工务总监在工作副本复现、修复并按原路径双倍率复试，品牌与空间总监同步核对图像和动作。'
const original = `批准施工。${annotation}${task}${annotation}`
const silent = { reply: null, outcome: 'success' } as const
function mail(reply = original) {
  return [
    post(1, manager, { reply, outcome: 'success', mailed: [works.id, design.id] }),
    post(2, works, { ...silent, answer: '目前尚无复测结论，未安装。' }),
    post(3, design, { ...silent, answer: '已核对图像和动作。' }),
    post(4, manager, { ...silent, mailed: [works.id] }, works),
    post(5, manager, { reply: null, openerKeepsTurn: true }, design),
    post(6, works, silent),
    post(7, manager, silent, works)
  ]
}

function replay(messages: BotGroupMessage[], roster = company, deliveries: Delivery[] = []) {
  const rows = roomRows({ group: { id: 'room' }, messages, replies: [] }, 'room')
  const receipts = observe(order, roster, rows, deliveries)
  return { ...order, receipts }
}

describe('working-copy repair assignments', () => {
  it('retains the decision through a follow-up and a merged read without a delivery', () => {
    const messages = mail()
    const next = replay(messages)
    expect(messages[0].turns[0].reply).toBe(original)
    expect(next.receipts.map((r) => r.action)).toEqual([
      'approve',
      'review',
      'review',
      'note',
      'note',
      'review',
      'note'
    ])
    expect(latestDecision(next)?.operationId).toBe('op1')
    expect(sourceOnly(next)).toBe(true)
    expect(workStage(next)).toBe('making')
    expect(latestRepair(next)).toBeUndefined()
    expect(currentRepairProof(next)).toBe(false)
  })

  it('links only an engineering file from the matching turn and still requires proof', () => {
    const messages = mail().slice(0, 3)
    messages[1].turns[0].answer = '已交源码修订。'
    const file: Delivery = {
      id: 'change',
      room: 'room',
      person: works.id,
      operation: 'op2',
      author: works.name,
      original: 'F:/team/change.patch',
      filename: 'change.patch',
      bytes: 32,
      recorded: 3,
      adopted: null
    }
    const other = replay(messages, company, [{ ...file, operation: 'other' }])
    expect(latestRepair(other)).toBeUndefined()
    const next = replay(messages, company, [file])
    expect(latestRepair(next)?.deliveryIds).toEqual([file.id])
    expect(currentRepairProof(next)).toBe(false)
    expect(workStage(next)).toBe('making')
  })

  it('recognizes native receipt before either answer without claiming a finished turn', () => {
    const messages = [mail()[0], post(2, works, {}), post(3, design, {})]
    const rows = roomRows({ group: { id: 'room' }, messages, replies: [] }, 'room')
    expect(directQuestion(rows[2], rows[1])).toBe(false)
    const next = replay(messages)
    expect(sourceOnly(next)).toBe(true)
    expect(next.receipts.slice(1).map((r) => r.action)).toEqual(['review', 'review'])
    expect(latestRepair(next)).toBeUndefined()
  })

  it('requires both directions of the named assignment and unambiguous recipients', () => {
    const [root, repair, check] = mail()
    expect(sourceOnly(replay([root, repair]))).toBe(false)
    expect(sourceOnly(replay([root, check]))).toBe(false)
    expect(sourceOnly(replay([root, repair, { ...check, rootRequestId: 'other' }]))).toBe(false)
    const duplicate = { ...company.people[1], id: 'another' }
    const roster = { ...company, people: [...company.people, duplicate] }
    expect(sourceOnly(replay([root, repair, check], roster))).toBe(false)
    check.requester = { ...manager, told: true }
    expect(sourceOnly(replay([root, repair, check]))).toBe(false)
    check.requester = manager
    root.turns[0].mailed = [works.id]
    expect(sourceOnly(replay([root, repair, check]))).toBe(false)
  })

  it('keeps unknown conditions, quotations and instructions outside the copy under review', () => {
    for (const text of [
      `据说${original}`,
      `${original}等批准后再动工。`,
      original.replace('复现、', '复现、发布并'),
      original.replace('工作副本', '生产环境'),
      original.replace('施工。', '施工，'),
      original.replace('修复并', `修复${annotation}并`)
    ]) {
      expect(latestDecision(replay(mail(text).slice(0, 3)))?.action).toBe('review')
    }
    expect(sourceOnly(replay(mail('批准施工。仅限指定副本。已交工务总监。')))).toBe(true)
  })

  it('keeps unmatched reads, ordinary empty turns and later decisions effective', () => {
    const messages = mail()
    expect(latestDecision(replay(messages.slice(0, 5)))?.action).toBe('review')
    const first = messages.slice(0, 3)
    expect(latestDecision(replay([...first, messages[4]]))?.action).toBe('review')
    expect(latestDecision(replay([...first, post(4, manager, silent)]))?.action).toBe('review')
    for (const [reply, action] of [
      ['暂缓施工。', 'review'],
      ['撤销批准。', 'decline']
    ]) {
      const change = post(8, manager, { reply, outcome: 'success' }, works)
      expect(latestDecision(replay([...messages, change]))?.action).toBe(action)
    }
  })
})

const user = { id: 'tester', name: '经营与服务总监' }
const team = [...bots, makeTestBot(user)]
const group = BotGroupSchema.parse({
  id: 'room',
  name: '项目组',
  hostId: 'local',
  revision: 1,
  folder: 'team',
  folderWorkspaceId: 'workspace',
  createdAt: 1,
  members: team.map(({ id }) => ({ botId: id, sessionId: `s-${id}` })),
  replyMode: { kind: 'mentions' }
})
const office = {
  ...company,
  bots: team,
  groups: [group],
  people: officeRoster(directory, team, [group])
}
const source: Delivery = {
  id: 'source',
  room: 'room',
  person: works.id,
  operation: 'op8',
  author: works.name,
  original: 'F:/team/修订.json',
  filename: '修订.json',
  bytes: 64,
  recorded: 9,
  adopted: null
}
const transfer =
  '已核对源码修复原件和三档复测证据，现由经营与服务总监独立试用同一工作副本，尚未安装或发布。'
const report = [
  '**R13 工作副本修复及使用部门双倍率试用均已通过，按源码阶段交付，原单仍待核，尚未安装或发布。**',
  '[工务单 JSON 原件](F:/team/修订.json) · [补丁](F:/team/change.patch)',
  '已核实原交件和请示均未操作，完整程序及原用户现场尚未复验，不代替本人验收。'
].join('\n\n')

describe('copy repair with a candidate trial', () => {
  const permission = '批准工务单第 1 版申请，限本地练习项目独立副本修复及实际候选复试。'
  const restriction = '未批准安装、发布或正式施工。'
  const grant = permission + restriction
  const edition: Delivery = {
    ...source,
    relays: ['op9', 'op13'].map((operation) => ({
      operation,
      person: manager.id,
      author: manager.name
    }))
  }
  const link = '[本版](F:/team/修订.json)'
  function thread(reply = grant) {
    return [
      post(1, manager, { reply, outcome: 'success', mailed: [works.id, design.id] }),
      post(2, works, silent),
      post(3, design, { ...silent, answer: '已核对位置。' }),
      post(
        4,
        manager,
        { ...silent, reply: '已请工务在复试时记录原入口。', mailed: [works.id] },
        design
      ),
      post(5, works, silent),
      post(6, manager, silent, works),
      { ...post(8, works, { ...silent, answer: `候选修订。${link}` }), requester: undefined },
      post(
        9,
        manager,
        { ...silent, reply: `已转交${link}独立复试。`, mailed: [user.id, design.id] },
        works
      ),
      post(10, user, { ...silent, answer: '已试用。' }),
      post(11, design, { ...silent, answer: '仍有一处遮挡。' }),
      post(12, manager, { ...silent, reply: '已看过测点。' }, user),
      post(
        13,
        manager,
        { ...silent, reply: `本版交付候选。局部未通过。${link} [测点](F:/team/测点.json)` },
        design
      )
    ]
  }

  const candidate = {
    deliveryId: edition.id,
    operationId: edition.operation,
    stage: 'candidate' as const,
    version: '1.5.9-rc.2',
    reproduction: '窄窗',
    change: '移开',
    rollback: '还原',
    test: '复试'
  }

  it('keeps the original decision and the engineering edition without installing or passing a trial', () => {
    const rows = thread()
    const current = workOrder.parse(replay(rows, office, [edition]))
    expect(latestDecision(current)).toMatchObject({
      operationId: 'op1',
      action: 'approve',
      repairScope: 'source',
      candidateTrial: true
    })
    expect(latestRepair(current)?.operationId).toBe('op8')
    expect(rows[0].turns[0].reply).toBe(grant)
    const proof = candidate
    const stable = { kind: 'stable' as const, version: '1.5.9' }
    const next = workOrder.parse({ ...current, ...repairUpdates(current, proof, stable) })
    expect(currentRepairProof(next)).toBe(true)
    expect(workStage(next)).toBe('making')
    expect(next.installation).toBeUndefined()
    expect(next.checked).toBeUndefined()
    for (const stage of ['release', undefined] as const) {
      const released = { ...proof, version: stable.version, stage }
      expect(currentRepairProof({ ...current, repairEvidence: released })).toBe(false)
      expect(() => repairUpdates(current, released, stable)).toThrow()
    }
    expect(() => repairUpdates(replay(mail()), proof, stable)).toThrow()
  })

  it('keeps observations for later candidates on the verified edition without completing the repair', () => {
    const order = workOrder.parse(replay(thread(), office, [edition]))
    const proof = { ...candidate, sha256: 'a'.repeat(64), version: '1.5.9-rc.7' }
    const running = { kind: 'candidate' as const, version: '1.5.9-rc.9' }
    const original = { ...order, ...repairUpdates(order, proof, running) }
    const trial = candidateTrial(original, running)
    const observe = (item = original, copy = proof, build = running) =>
      observeCandidate(item, trial, copy, build, '从项目板进入，标题完整', false)
    const saved = workOrder.parse(JSON.parse(JSON.stringify({ ...original, ...observe() })))
    expect(recordOf(saved).repairObservations).toEqual([
      expect.objectContaining({
        version: '1.5.9-rc.7',
        running,
        deliveryId: edition.id,
        operationId: edition.operation,
        sha256: proof.sha256,
        note: '从项目板进入，标题完整',
        reproduced: false
      })
    ])
    expect(saved.repairEvidence).toEqual(proof)
    expect(saved.installation).toBeUndefined()
    expect(saved.checked).toBeUndefined()
    expect(saved.repairTests).toBeUndefined()
    expect(workStage(saved)).toBe('making')
    expect(candidateTrial(original, { ...running, version: proof.version })).toBeDefined()
    expect(candidateTrial(original, { ...running, version: '1.5.9-rc.6' })).toBeUndefined()
    expect(candidateTrial(original, { kind: 'stable', version: '1.5.9' })).toBeUndefined()
    expect(() => observe({ ...original, receipts: replay(mail()).receipts })).toThrow()
    expect(() => observe(original, { ...proof, operationId: 'other' })).toThrow()
    expect(() => observe(original, { ...proof, sha256: 'b'.repeat(64) })).toThrow()
    expect(() => observe(original, proof, { ...running, version: '1.5.9-rc.10' })).toThrow()
  })

  it('requires a direct current decision with both limits, never assembled from two answers', () => {
    for (const reply of [
      grant,
      ['批准本版申请，仅限独立工作副本修复并候选包复试。未批准安装。', annotation].join(''),
      '同意本版申请：仅在工作副本内核修并对候选包复测，不含安装和上线。',
      '**批准第1版工务单申请，只限隔离副本修复及候选复试。** 不批准正式施工。'
    ]) {
      expect(latestDecision(replay(thread(reply).slice(0, 3)))).toMatchObject({
        action: 'approve',
        candidateTrial: true
      })
    }
    for (const reply of [
      `转述：${grant}`,
      `“${grant}”`,
      grant.replace('1', '2'),
      grant.replace('修复', '只读核查'),
      `${permission}未批准安装或修复。`,
      `${grant}待核。`,
      `${grant}仍待复核。`,
      `${grant}需老板确认。`,
      `${grant}须先审核再处理。`,
      `${grant}暂缓办理。`,
      `${grant}撤销批准。`
    ]) {
      expect(canBuild(replay(thread(reply).slice(0, 3)))).toBe(false)
    }
    const split = thread(permission).slice(0, 3)
    split[0].turns[0].answer = restriction
    expect(canBuild(replay(split))).toBe(false)
    const other = thread().slice(0, 3)
    other[0].turns[0].sessionId = 'different'
    expect(canBuild(replay(other))).toBe(false)
  })

  it('keeps holds, returns and missing relays effective through later progress', () => {
    for (const extra of [
      '撤销批准。',
      '本单退回返工。',
      '先等复核。',
      '本单仍待复核。',
      '暂缓副本修复。',
      '变更为第2版。'
    ]) {
      const messages = thread()
      messages[10].turns[0].reply = `已看过测点。${extra}`
      expect(canBuild(replay(messages, office, [edition]))).toBe(false)
    }
    expect(canBuild(replay(thread(), office, [source]))).toBe(false)
    expect(canBuild(replay(thread(), office, [{ ...edition, integrity: 'changed' }]))).toBe(false)
    const changed = thread()
    changed[11].turns[0].reply = '交付候选。[新件](F:/team/其他.json)'
    expect(canBuild(replay(changed, office, [edition]))).toBe(false)
  })
})

function trial(reply: string | null = report, request = transfer) {
  const file = post(8, works, { ...silent, answer: '按源码阶段交付 [原件](F:/team/修订.json)。' })
  // As returned by the room page, without the internal mailFollowUp flag.
  file.requester = undefined
  return [
    ...mail(),
    file,
    post(9, manager, { ...silent, reply: request, mailed: [user.id] }, works),
    post(10, user, { ...silent, answer: '使用部门已独立试用工作副本，未安装。' }),
    post(11, manager, { ...silent, reply }, user)
  ]
}

it('distinguishes a review handoff from retracting the attached edition', () => {
  const file = { ...source, operation: 'op2' }
  const verify = (reply: string) =>
    replay(
      [
        post(1, manager, { ...silent, reply: '只核查原件，不批准施工。' }),
        post(2, works, { ...silent, reply })
      ],
      office,
      [file]
    )
  const request = '已提交复查记录，核完请在原话题点名总经理收回'
  const report = verify(`${request}。`)
  expect(report.receipts[1]).toMatchObject({ action: 'deliver', deliveryIds: [file.id] })
  expect(canBuild(report)).toBe(false)
  expect(workStage(report)).toBe('declined')
  expect(verify(`${request}本次交件。`).receipts[1].action).toBe('blocked')
  expect(verify(`${request}。本版作废。`).receipts[1].action).toBe('blocked')
})

it('keeps relays tied to their original turn without granting permission to repair', () => {
  const qa = { id: 'qa', name: '质量与审计总监' }
  const staff = [...team, makeTestBot(qa)]
  const roster = { ...office, bots: staff, people: officeRoster(directory, staff, [group]) }
  const messages = [
    post(1, manager, { ...silent, reply: '只核查原有材料。' }),
    post(2, works, { ...silent, reply: '已核对旧记录。' }),
    post(3, design, { ...silent, reply: '引用同一记录，本人未试用。' }),
    post(4, qa, { ...silent, reply: '仅核实记录。' }),
    post(5, manager, { ...silent, reply: '收到核查结果，保留试用意见。' }, qa)
  ]
  const files = ['a', 'b'].map((id) => ({
    ...source,
    id,
    person: manager.id,
    author: manager.name,
    operation: 'op1',
    relays: messages.slice(1).map(({ turns: [t] }) => ({
      person: t.botId,
      author: t.botName,
      operation: t.operationId
    }))
  }))
  const next = replay(messages, roster, files)
  const current = { ...next, status: workStage(next) }
  const rows = roomRows({ group, messages, replies: [] }, group.id)
  const decision = latestDecision(current)
  const owners = next.receipts.map((receipt) => {
    const reply = receiptRow(current, receipt, rows)
    return reply && originalFiles(receipt, reply, files).map((file) => file.id)
  })
  expect(owners).toEqual([['a', 'b'], [], [], [], []])
  expect(repairReview(current, decision, rows)?.answer).toBe(messages[4].turns[0].reply)
  expect(
    repairReview(
      current,
      decision,
      rows.filter((row) => row.post.sequence !== 5)
    )
  ).toBeUndefined()
  expect(repairReview({ ...current, revision: 2 }, decision, rows)).toBeUndefined()
  expect(current.status).toBe('review')
  expect(canBuild(current)).toBe(false)
  expect(latestRepair(current)).toBeUndefined()
  expect(current.checked).toBeUndefined()
})

describe('working-copy trial after a source delivery', () => {
  it('retains approval and the original file without accepting the pending card', () => {
    const shorter = '隔离副本复测通过。以源代码阶段提交。\n[源码](F:/team/修订.json)'
    const other = '已收到源码交件，交给经营与服务总监复测隔离副本。'
    const replies = [
      [report, transfer],
      [null, transfer],
      [shorter, other]
    ] as const
    for (const [text, request] of replies) {
      const messages = trial(text, request)
      const next = replay(messages, office, [source])
      expect(next.receipts.slice(-4).map((r) => r.action)).toEqual([
        'deliver',
        'note',
        'review',
        'note'
      ])
      expect(messages[10].turns[0].reply).toBe(text)
      expect(latestDecision(next)?.operationId).toBe('op1')
      expect(canBuild(next)).toBe(true)
      expect(sourceOnly(next)).toBe(true)
      expect(latestRepair(next)?.deliveryIds).toEqual([source.id])
      expect(currentRepairProof(next)).toBe(false)
      expect(workStage(next)).toBe('making')
      expect(next.checked).toBeUndefined()
      expect(next.installation).toBeUndefined()
    }
  })

  it('recognizes a suffix after bold text on a relay without hiding changes', () => {
    const file: Delivery = {
      ...source,
      relays: [{ person: manager.id, author: manager.name, operation: 'op11' }]
    }
    const text = [
      `**隔离副本复测通过，以源代码阶段提交，原单仍待核。**${annotation}`,
      '[源码](F:/team/修订.json)',
      `不代本人验收。${annotation}`
    ].join('\n\n')
    const messages = trial(text)
    const next = replay(messages, office, [file])
    expect(messages[10].turns[0].reply).toBe(text)
    expect(next.receipts[7]).toMatchObject({ action: 'deliver', deliveryIds: [file.id] })
    expect(next.receipts[10]).toMatchObject({ action: 'note', deliveryIds: [file.id] })
    expect(latestDecision(next)?.operationId).toBe('op1')
    expect(latestRepair(next)?.operationId).toBe('op8')
    expect(sourceOnly(next)).toBe(true)
    expect(workStage(next)).toBe('making')
    expect(currentRepairProof(next)).toBe(false)

    for (const edited of [
      text.replace('原单仍待核', `原单${annotation}仍待核`),
      `${text}暂缓施工。`,
      `${text}原件退件返工。`,
      `${text}改为先等本人决定。`
    ]) {
      const held = replay(trial(edited), office, [file])
      expect(latestDecision(held)?.action).toBe('review')
      expect(canBuild(held)).toBe(false)
    }
    const revoked = replay(trial(`${text}撤销批准。`), office, [file])
    expect(latestDecision(revoked)?.action).toBe('decline')
    expect(canBuild(revoked)).toBe(false)
  })

  it('requires the original file, engineer, recipient, session and successful answer', () => {
    expect(canBuild(replay(trial(), office))).toBe(false)
    const changed = trial(report.replace('修订.json', '其他.json'))
    expect(canBuild(replay(changed, office, [source]))).toBe(false)
    const other = trial()
    other[10].answeredBy = design
    expect(canBuild(replay(other, office, [source]))).toBe(false)
    const told = trial()
    told[7].requester = { ...manager, told: true }
    expect(canBuild(replay(told, office, [source]))).toBe(false)
    const edits: [number, Partial<BotGroupTurn>][] = [
      [7, { mailbox: undefined }],
      [7, { sessionId: 'other' }],
      [8, { mailed: [design.id] }],
      [9, { sessionId: 'other' }],
      [9, { answer: '试用未通过，退件返工。' }],
      [9, { outcome: undefined }]
    ]
    for (const [index, edit] of edits) {
      const messages = trial()
      Object.assign(messages[index].turns[0], edit)
      expect(canBuild(replay(messages, office, [source]))).toBe(false)
    }
  })

  it('keeps a real hold, return, new condition or reversal in force', () => {
    for (const text of [
      '原单仍待核。',
      report.replace('原单仍待核', '施工决定仍待核'),
      `${report}暂缓施工。`,
      `${report}原件退件返工。`,
      `${report}需本人确认后方可继续。`
    ]) {
      expect(latestDecision(replay(trial(text), office, [source]))?.action).toBe('review')
    }
    const revoked = replay(trial(`${report}撤销批准。`), office, [source])
    expect(latestDecision(revoked)?.action).toBe('decline')
    expect(canBuild(revoked)).toBe(false)
    expect(canBuild(replay(trial(report, `${transfer}退件。`), office, [source]))).toBe(false)
  })
})

it('keeps one seat approval through peer reads and separates installer acceptance from installation', () => {
  const maker = { id: 'maker', name: '生产技术总监' }
  const staff = [...team, makeTestBot(maker)]
  const roster = { ...office, bots: staff, people: officeRoster(directory, staff, [group]) }
  const ticket = workOrder.parse({
    ...order,
    intent: 'expand',
    description: '独立增设一套桌椅',
    target: {
      id: 'seat',
      kind: 'seat',
      label: '客务部 · 经营与服务总监的工位',
      roomId: 'dept/ops',
      botId: user.id,
      version: '3'
    },
    seatReuse: {
      sourceOrderId: 'old',
      sourceOrderRevision: 1,
      sourceRoomId: 'another',
      sourceLayoutRevision: 2,
      deskId: 'd',
      seatId: 's'
    }
  })
  const file = {
    ...source,
    person: maker.id,
    operation: 'op4',
    author: maker.name,
    original: 'F:/team/工位.json',
    filename: '工位.json'
  }
  const approve =
    '批准施工。工单修订第1版、客务部 布置第3版已分别核对，按指定共用摆法为经营与服务总监独立增设一套工位。已在原话题交生产技术总监制作唯一原件。'
  const send =
    '[经营与服务总监工位.json｜原件](F:/team/工位.json) 已核对通过并交工务办理，当前卡在工务单回执同步。'
  const waiting = '工务单仍卡在施工批准与工务接手回执登记，两栏均显示待核，现场尚未开放安装。'
  const messages = [
    post(1, manager, { ...silent, reply: approve, mailed: [design.id, maker.id] }),
    post(2, design, { ...silent, answer: '选用现有桌椅' }),
    post(3, manager, { reply: null, openerKeepsTurn: true }, design),
    post(4, maker, { ...silent, answer: '[交付](F:/team/工位.json)' }),
    post(5, manager, { ...silent, reply: '批准施工。' }, maker),
    post(6, manager, { ...silent, reply: send, mailed: [works.id] }, maker),
    post(7, works, { ...silent, answer: '工务已接手工位安装', reply: waiting }),
    post(8, manager, { reply: null, openerKeepsTurn: true }, works)
  ]
  messages[0].text = workBrief(ticket, roster, '客务部')
  for (const message of messages.slice(1)) {
    message.id = `mail:${message.turns[0].sessionId}:${message.sequence}`
  }
  function assess(input: BotGroupMessage[], original = file.original) {
    const rows = roomRows({ group, messages: input, replies: [] }, 'room')
    return { ...ticket, receipts: observe(ticket, roster, rows, [{ ...file, original }]) }
  }
  const recorded = assess(messages)
  expect(latestDecision(recorded)?.operationId).toBe('op1')
  expect(productionOf(recorded)?.operationId).toBe('op4')
  expect(workStage(recorded)).toBe('making')
  expect(productionOf(assess(messages, file.original.replace('team', 'other')))).toBeUndefined()
  expect(productionOf(assess(messages, file.original.replaceAll('/', '\\')))?.operationId).toBe(
    'op4'
  )
  for (const [i, edit] of [
    [0, { reply: approve.replace('布置第3版', '布置第2版') }],
    [0, { reply: approve.replace(user.name, '小叶') }],
    [0, { reply: '收到。' }],
    [5, { reply: `${send}撤回批准。` }],
    [5, { reply: send.replace('team', 'elsewhere') }],
    [5, { mailed: [design.id] }],
    [6, { reply: `${waiting}暂缓安装。` }],
    [6, { outcome: undefined }],
    [6, { continuedBy: 'op9' }],
    [6, { openerKeepsTurn: true }],
    [6, { answer: '工务已接手工位安装。已退回生产返工。' }],
    [6, { answer: '工务已接手工位安装。但不负责安装。' }],
    [6, { answer: '工务已接手工位安装。等审批通过再安装。' }],
    [6, { answer: '尚未接手。' }]
  ] as const) {
    const changed = structuredClone(messages)
    Object.assign(changed[i].turns[0], edit)
    expect(productionOf(assess(changed))).toBeUndefined()
  }
})
