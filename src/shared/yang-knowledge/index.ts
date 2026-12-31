export type KnowledgeScope = { personId: string; projectId: string }
export type Choice = { id: string; name: string }
export type KnowledgeBookmark = {
  id: string
  sourceId: string
  reference: string
  title: string
  taskId?: string
  shared: boolean
}
export type KnowledgeTarget = KnowledgeScope & { taskId?: string }
export type KnowledgeCatalog = {
  servers: Choice[]
  employees: Choice[]
  disabled: Choice[]
  inactive: Choice[]
  mcpStatus: 'ready' | 'disabled' | 'offline'
}
export type ToolChoice = { name: string; inputs: string[]; readOnly?: boolean }
export type ManageRequest =
  | { action: 'catalog' }
  | { action: 'submit'; sourceId: string }
  | { action: 'tools'; serverId: string }
  | { action: 'pick' }
  | { action: 'projects'; ticket: string; vaultId: string; privacy: 'public' | 'internal' }
  | {
      action: 'attach'
      name: string
      source:
        | {
            kind: 'mcp'
            serverId: string
            searchTool: string
            readTool: string
            readKey: 'uri' | 'id'
            writeTool?: string
          }
        | {
            kind: 'employee'
            profile: string
            purpose: 'employee_training' | 'hotel_static_service_questions'
          }
        | {
            kind: 'federated'
            ticket: string
            vaultId: string
            project: string
            noteIds?: string[]
            hubWriter?: boolean
            privacy: 'public' | 'internal'
          }
    }
  | { action: 'remove' | 'restore'; sourceId: string }
export type KnowledgeRequest = KnowledgeScope &
  (
    | { action: 'methods'; sourceIds?: string[]; terms: string[] }
    | { action: 'list' }
    | { action: 'bookmarks'; taskId?: string }
    | { action: 'bookmark'; sourceId: string; citation: string; taskId?: string; shared: boolean }
    | { action: 'reopen' | 'unpin'; sourceId: string; id: string; taskId?: string }
    | ManageRequest
    | { action: 'search'; sourceId: string; query: string }
    | { action: 'read'; sourceId: string; citation: string }
    | { action: 'write'; sourceId: string; text: string }
  )
export type KnowledgeSource = {
  grantRevision?: string
  intentDefault?: boolean
  id: string
  name: string
  kind: 'mcp' | 'employee' | 'federated'
  writable: boolean
  hubWriter?: boolean
}
export type KnowledgeHit = { citation: string; title: string; reference: string; summary: string }
export type MethodExcerpt = {
  sourceId: string
  title: string
  reference: string
  text: string
  grantRevision?: string
}
export type KnowledgeReply =
  | { action: 'methods'; items: MethodExcerpt[]; unavailable: number }
  | { action: 'bookmarks'; items: KnowledgeBookmark[] }
  | { action: 'catalog'; catalog: KnowledgeCatalog }
  | { action: 'tools'; tools: ToolChoice[] }
  | { action: 'pick'; ticket: string; vaults: Choice[] }
  | { action: 'projects'; projects: string[] }
  | { action: 'saved' | 'cancelled' }
  | { action: 'list'; sources: KnowledgeSource[] }
  | { action: 'search'; hits: KnowledgeHit[] }
  | { action: 'read'; text: string; grantRevision?: string }
  | { action: 'write'; receipt: string; verified: boolean }
  | { action: 'error'; reason: 'unavailable' | 'denied' | 'expired' | 'unconfirmed' }

export type KnowledgeBridge = (request: KnowledgeRequest) => Promise<KnowledgeReply>
