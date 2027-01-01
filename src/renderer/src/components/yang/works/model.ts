import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'

const text = z.string().trim().min(1)
const target = z.object({
  kind: z.enum([
    'room',
    'furniture',
    'seat',
    'employee',
    'appearance',
    'delivery',
    'tool',
    'software'
  ]),
  id: text,
  label: text,
  roomId: text.optional(),
  roomKey: text.optional(),
  instanceId: text.optional(),
  slotId: text.optional(),
  kindId: text.optional(),
  station: z.enum(['gear', 'wiring', 'discovery']).optional(),
  toolOperationId: text.optional(),
  botId: text.optional(),
  departmentId: text.optional(),
  projectId: text.optional(),
  sessionId: text.optional(),
  groupId: text.optional(),
  threadId: text.optional(),
  version: text.optional(),
  part: text.optional(),
  x: z.number().optional(),
  y: z.number().optional()
})
const attachment = z.object({ id: text, label: text, version: text.optional() })
const seatReuse = z.strictObject({
  sourceOrderId: text,
  sourceOrderRevision: z.number().int().positive(),
  sourceRoomId: text,
  sourceLayoutRevision: z.number().int().nonnegative(),
  deskId: text,
  seatId: text
})
export type SeatReuseRef = z.infer<typeof seatReuse>
const origin = z.object({
  botId: text,
  operationId: text,
  groupId: text.optional(),
  threadId: text.optional()
})
const build = z.object({
  version: text,
  kind: z.enum(['development', 'candidate', 'stable', 'unknown'])
})
const screen = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  pixelRatio: z.number().positive()
})

export const feedback = z.object({
  description: text,
  scope: z.enum(['part', 'whole']).optional(),
  attachments: z.array(attachment).optional()
})
export const request = feedback.extend({
  target,
  seatReuse: seatReuse.optional(),
  intent: z.enum(['repair', 'make', 'expand', 'structure']).optional(),
  source: origin.optional(),
  reportedBuild: build.optional(),
  reportedScreen: screen.optional()
})
export type WorkTarget = z.infer<typeof target>
export type WorkAttachment = z.infer<typeof attachment>
export type WorkRequest = z.infer<typeof request>
export type WorkFeedback = z.infer<typeof feedback>

const labels = {
  draft: '等你交办',
  sent: '已送到总经理',
  review: '经理研判中',
  declined: '暂不施工',
  owner: '底层调整，等你决定',
  approved: '经理已批准',
  making: '部门协作中',
  ready: '可试装',
  pendingInstall: '待安装',
  installed: '已安装',
  testing: '待现场复试',
  complete: '已验收',
  restored: '已撤回',
  blocked: '需要处理'
} as const

export type WorkStatus = keyof typeof labels
const statuses = Object.keys(labels).filter((key): key is WorkStatus => Object.hasOwn(labels, key))

export function workStatusLabel(status: WorkStatus, order?: Pick<WorkOrder, 'intent' | 'target'>) {
  // A saved review can precede the reply or include a review of existing material.
  if (status === 'review' && order?.intent === 'repair' && order.target.kind === 'software') {
    return '修复许可待核'
  }
  return labels[status]
}

const assignment = z.object({
  groupId: text,
  threadId: text.optional(),
  postId: text,
  sequence: z.number(),
  botId: text,
  sessionId: text,
  operationId: text,
  recipient: z.enum(['manager', 'producer']).optional()
})
export type WorkAssignment = z.infer<typeof assignment>

const receipt = z.object({
  botId: text,
  operationId: text,
  role: z.enum(['manager', 'design', 'production', 'engineering', 'quality', 'user']),
  repairScope: z.literal('source').optional(),
  candidateTrial: z.literal(true).optional(),
  action: z.enum([
    'review',
    'decline',
    'approve',
    'escalate',
    'deliver',
    'build',
    'test',
    'blocked',
    'note'
  ]),
  deliveryIds: z.array(text),
  sequence: z.number().optional(),
  sessionId: text.optional(),
  revision: z.number().int().positive().optional(),
  version: text.optional()
})
export type WorkReceipt = z.infer<typeof receipt>

const toolLink = z.object({
  station: z.enum(['gear', 'wiring', 'discovery']),
  itemId: text,
  personId: text,
  projectId: text.optional()
})

const installation = z.object({
  kind: z.enum(['desk', 'borrow', 'asset', 'look', 'repair', 'delivery', 'tool']),
  revision: z.number(),
  roomId: text.optional(),
  roomKey: text.optional(),
  instanceIds: z.array(text),
  seatId: text.optional(),
  personId: text.optional(),
  sessionId: text.optional(),
  assetId: text.optional(),
  part: text.optional(),
  version: text.optional(),
  deliveryId: text.optional(),
  tool: toolLink.optional(),
  note: text.optional(),
  previous: z
    .object({
      personId: text.optional(),
      sessionId: text.optional(),
      tools: z.array(z.object({ instanceId: text, link: toolLink })).optional()
    })
    .optional(),
  saved: z.number(),
  at: z.number()
})
export type Installation = z.infer<typeof installation>

const repair = z.object({
  deliveryId: text,
  operationId: text,
  version: text.optional(),
  stage: z.enum(['source', 'candidate', 'release']).optional(),
  reproduction: text,
  change: text,
  rollback: text,
  test: text,
  result: text.optional(),
  sha256: text.optional()
})
const check = z.object({
  at: z.number(),
  note: text,
  operationId: text.optional(),
  room: text.optional(),
  sequence: z.number().optional(),
  deliveryId: text.optional(),
  sha256: text.optional()
})
const revision = feedback.extend({
  seatReuse: seatReuse.optional(),
  scope: z.enum(['part', 'whole']),
  attachments: z.array(attachment),
  revision: z.number().int().positive(),
  status: z.enum(statuses),
  posted: assignment.optional(),
  continuation: z
    .object({
      messageId: text,
      operationId: text.optional(),
      sequence: z.number().int().positive().optional(),
      stopId: text,
      botId: text,
      sessionId: text,
      deliveryId: text,
      sha256: text,
      approvalId: text,
      request: text
    })
    .optional(),
  sending: z
    .object({
      messageId: text,
      groupId: text,
      threadId: text.optional(),
      botId: text,
      sessionId: text
    })
    .optional(),
  receipts: z.array(receipt),
  owner: z.enum(['agree', 'decline']).optional(),
  ownerDecisionId: text.optional(),
  checked: check.optional(),
  installation: installation.optional(),
  problem: text.optional(),
  reportedBuild: build.optional(),
  reportedScreen: screen.optional(),
  repairEvidence: repair.optional(),
  repairHistory: z
    .array(
      z.object({
        evidence: repair,
        installation: installation.optional(),
        checked: check.optional(),
        at: z.number()
      })
    )
    .optional(),
  // Observations are tied to a delivery but never count as formal pass/fail checks.
  repairObservations: z
    .array(
      check.extend({
        deliveryId: text,
        operationId: text,
        sha256: text,
        version: text,
        running: build,
        reproduced: z.boolean()
      })
    )
    .optional(),
  repairTests: z
    .array(
      check.extend({
        deliveryId: text,
        passed: z.boolean(),
        running: build
      })
    )
    .optional(),
  updatedAt: z.number()
})
export const workOrder = lazyZodSchema(() =>
  revision.extend({
    id: text,
    target,
    intent: z.enum(['repair', 'make', 'expand', 'structure']),
    source: origin.optional(),
    createdAt: z.number(),
    history: z.array(revision)
  })
)
export const recordOf = (order: WorkOrder) => revision.parse(order)
export type WorkOrder = z.infer<typeof workOrder>

export const workTag = (order: Pick<WorkOrder, 'id' | 'revision'>) =>
  `【工务单 ${order.id}·${order.revision}】`
