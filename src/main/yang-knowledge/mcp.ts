import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { CallToolResultSchema, ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { initializeChild, McpPeer } from '../mcp-servers/shared-process/shared-mcp-peer'
import { terminateSessionWithTimeout } from '../mcp-servers/agent-files/mcp-http-bridge-protocol'
import { secureEndpoint, type Binding } from './policy'
import type { ToolChoice } from '../../shared/yang-knowledge'

type McpBinding = Pick<Extract<Binding, { kind: 'mcp' }>, 'agent' | 'workspaceKey' | 'serverId'>

async function resolveServer(source: McpBinding) {
  const { mcpServerForLaunch } = await import('../mcp-servers/mcp-host-list-launch')
  return mcpServerForLaunch(source.serverId, source.agent, { key: source.workspaceKey })
}

export function inspectTools(
  source: McpBinding,
  check: () => Promise<void>
): Promise<ToolChoice[]> {
  return invoke(source, null, {}, check)
}

export function invoke(
  source: McpBinding,
  tool: null,
  args: Record<string, string>,
  checkPolicy: () => Promise<void>
): Promise<ToolChoice[]>
export function invoke(
  source: McpBinding,
  tool: string,
  args: Record<string, string>,
  checkPolicy: () => Promise<void>
): Promise<unknown>
export async function invoke(
  source: McpBinding,
  tool: string | null,
  args: Record<string, string>,
  checkPolicy: () => Promise<void>
) {
  const { botToolRelay, MCP_HOST_LIST_RELAY_OWNER } =
    await import('../bots/tool-relay/bot-tool-relay')
  const { mcpHostListFolder } = await import('../mcp-servers/mcp-host-list-folder')
  const { sharedMcpProcessIds } = await import('../mcp-servers/mcp-shared-process-servers')
  const { SessionMcpTools } = await import('../mcp-servers/session-mcp-tools')
  const hostRevocationGeneration = botToolRelay.hostRevocationGeneration(MCP_HOST_LIST_RELAY_OWNER)
  const server = await resolveServer(source)
  if (!server) {
    throw new Error('Disabled')
  }
  const folder = mcpHostListFolder()
  const sharedProcesses = await sharedMcpProcessIds(folder)
  if (!('url' in server) && sharedProcesses.get(server.name) !== source.serverId) {
    throw new Error('Shared server required')
  }
  const session = await SessionMcpTools.for(
    botToolRelay,
    { agent: 'yang-knowledge', bot: null, hostRevocationGeneration },
    { host: { folder, servers: [server], sharedProcesses } }
  )
  const endpoint = session.servers[0]
  if (!endpoint || !('url' in endpoint)) {
    throw new Error('No endpoint')
  }
  const check = async () => {
    await checkPolicy()
    if (
      JSON.stringify(await resolveServer(source)) !== JSON.stringify(server) ||
      hostRevocationGeneration !== botToolRelay.hostRevocationGeneration(MCP_HOST_LIST_RELAY_OWNER)
    ) {
      throw new Error('Revoked')
    }
  }
  return callEndpoint(endpoint.url, endpoint.headers ?? {}, tool, args, check)
}

async function callEndpoint(
  url: string,
  headers: Record<string, string>,
  tool: string | null,
  args: Record<string, string>,
  check: () => Promise<void>
) {
  const peer = new McpPeer()
  const transport = new StreamableHTTPClientTransport(secureEndpoint(url), {
    requestInit: { headers, redirect: 'error' }
  })
  const options = { timeout: 8000, signal: AbortSignal.timeout(15000) }
  try {
    const init = await initializeChild(peer, transport, 8000)
    if (!init.capabilities.tools) {
      throw new Error('Missing tools')
    }
    let cursor: string | undefined
    const tools: ToolChoice[] = []
    const seen = new Set<string>()
    for (;;) {
      const list = await peer.request(
        { method: 'tools/list', params: cursor ? { cursor } : {} },
        ListToolsResultSchema,
        options
      )
      if (tool === null) {
        for (const entry of list.tools) {
          tools.push({
            name: entry.name,
            inputs: Object.keys(entry.inputSchema.properties ?? {}),
            readOnly: entry.annotations?.readOnlyHint
          })
        }
        if (!list.nextCursor) {
          await check()
          return tools
        }
      } else if (list.tools.some((t) => t.name === tool)) {
        break
      }
      cursor = list.nextCursor
      if (!cursor || seen.has(cursor) || seen.size >= 64) {
        throw new Error('Tool unavailable')
      }
      seen.add(cursor)
    }
    await check()
    const result = await peer.request(
      { method: 'tools/call', params: { name: tool, arguments: args } },
      CallToolResultSchema,
      options
    )
    await check()
    if (result.isError) {
      throw new Error('Tool failed')
    }
    if (result.structuredContent) {
      return result.structuredContent
    }
    const first = result.content[0]
    if (first?.type !== 'text' || result.content.length !== 1) {
      throw new Error('Expected JSON')
    }
    const value: unknown = JSON.parse(first.text)
    return value
  } finally {
    await terminateSessionWithTimeout(transport, 1000)
    await peer.close()
  }
}
