import type { KnowledgeRequest, KnowledgeReply } from '../../../../../shared/yang-knowledge'
export async function request(input: KnowledgeRequest): Promise<KnowledgeReply> {
  try {
    const bridge = window.api?.yangKnowledge
    if (bridge) {
      return await bridge(input)
    }
  } catch {
    // IPC errors can contain private paths.
  }
  return {
    action: 'error',
    reason: input.action === 'write' || input.action === 'submit' ? 'unconfirmed' : 'unavailable'
  }
}
