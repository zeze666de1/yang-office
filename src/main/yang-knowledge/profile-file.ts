import {
  createAgentConfig,
  readAgentConfigText,
  writeAgentConfigIfUnchanged
} from '../mcp-servers/agent-configs/agent-config-file-write'

// Read through the same per-path queue so a file held for comparison never looks absent.
export const readProfileFile = readAgentConfigText

export function saveProfileFile(path: string, previous: string | null, contents: string) {
  return previous === null
    ? createAgentConfig(path, contents)
    : writeAgentConfigIfUnchanged(path, contents, previous)
}
