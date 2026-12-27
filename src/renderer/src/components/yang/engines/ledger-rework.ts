import { isBotGroupPersonPost } from '../../../../../shared/bots/bot-group-turn-takeovers'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { deliverySource } from '../studio/targets'
import type { SessionRow } from '../workshop/history'
import { assignmentRows } from '../works/dispatch'
import type { WorkOrder } from '../works/model'

// Legacy requests predate the link to a specific delivery.
function requestsRework(text: string) {
  return (
    text.includes('请用绘图工具修改附图') ||
    text.includes('Edit the attached image with the image tool.') ||
    text.includes('修改后把配套版交回原话题') ||
    text
      .split(/[，。！？；\r\n]/u)
      .some(
        (part) =>
          !/不要|不用|不必|无需|取消|别再/u.test(part) &&
          /(?:(?:请|麻烦)先?|^\s*先)(?:用.{1,48}?)?(?:登记|记录|新建|添加|记一项|记一条).{0,24}返[修工](?:待办|事项|任务)/u.test(
            part
          )
      )
  )
}

export function reworkOperations(
  rows: readonly SessionRow[],
  orders: readonly WorkOrder[],
  deliveries: readonly Delivery[]
) {
  const operations = new Set<string>()
  const byOperation = new Map<string, SessionRow>()
  for (const row of rows) {
    const { post, turn } = row
    if (post.author.kind === 'owner' && !post.automationRun) {
      byOperation.set(turn.operationId, row)
      if (requestsRework(post.text)) {
        operations.add(turn.operationId)
      }
    }
  }
  if (!byOperation.size) {
    return operations
  }

  // A later edit moves the original assignment into history.
  for (const order of orders) {
    const { target } = order
    if (order.intent !== 'make' || target.kind !== 'delivery') {
      continue
    }
    for (const version of [order, ...order.history]) {
      const { posted, description } = version
      if (posted?.recipient !== 'producer' || !description.trim()) {
        continue
      }
      const row = byOperation.get(posted.operationId)
      if (
        !row ||
        !isBotGroupPersonPost(row.post) ||
        row.post.rootRequestId ||
        row.post.triggeredBy ||
        !row.post.text.includes(description.trim()) ||
        !assignmentRows({ ...order, ...version }, [row]).length
      ) {
        continue
      }
      const { row: source } = deliverySource(target, deliveries)
      if (
        source?.room === row.room &&
        source.person === row.turn.botId &&
        source.operation !== row.turn.operationId &&
        (!target.groupId || target.groupId === posted.groupId) &&
        (!target.threadId || target.threadId === posted.threadId)
      ) {
        operations.add(row.turn.operationId)
      }
    }
  }
  return operations
}
