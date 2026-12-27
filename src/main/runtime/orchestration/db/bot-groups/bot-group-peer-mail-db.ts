import type { OrchestrationDbConnection } from '../orchestration-db'

export function bindBotGroupPeerMail(
  this: OrchestrationDbConnection,
  messageId: string,
  operationId: string
): void {
  this.db
    .prepare(
      'INSERT OR IGNORE INTO bot_group_peer_mail_operations(message_id, operation_id) SELECT ?, operation_id FROM active_bot_group_operations WHERE operation_id = ?'
    )
    .run(messageId, operationId)
}

export function getBotGroupPeerMailOperation(
  this: OrchestrationDbConnection,
  messageId: string
): string | null {
  const row = this.db
    .prepare(
      'SELECT operation_id FROM bot_group_peer_mail_operations p JOIN active_bot_group_operations USING(operation_id) WHERE p.message_id = ?'
    )
    .get(messageId)
  return row ? String(row.operation_id) : null
}

export function bindBotGroupWorker(
  this: OrchestrationDbConnection,
  dispatchId: string,
  operationId: string
): void {
  this.db
    .prepare(
      'INSERT OR IGNORE INTO bot_group_worker_operations(dispatch_id, operation_id) SELECT ?, operation_id FROM active_bot_group_operations WHERE operation_id = ?'
    )
    .run(dispatchId, operationId)
}

export function getBotGroupWorkerOperation(
  this: OrchestrationDbConnection,
  dispatchId: string
): string | null {
  const row = this.db
    .prepare(
      'SELECT operation_id FROM bot_group_worker_operations JOIN active_bot_group_operations USING(operation_id) WHERE dispatch_id = ?'
    )
    .get(dispatchId)
  return row ? String(row.operation_id) : null
}
