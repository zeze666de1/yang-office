import { BOT_TEXT_LEFT_OUT, redactBotText } from './bots/bot-text-scan'
import { redactServerPaths } from './observability/server-path-redaction'

export type DiscoveryRequest =
  | { action: 'read' | 'pick' | 'forget' }
  | { action: 'reveal'; version: string }

export type DiscoveryResult =
  | { status: 'ready'; day: string; version: string; modified: number; text: string }
  | { status: 'missing' | 'empty' | 'large' | 'unavailable' | 'changed' | 'unlinked' | 'canceled' }

export type DiscoveryBridge = (request: DiscoveryRequest) => Promise<DiscoveryResult>

// The viewer renders text only. File destinations and local credentials stay in the source.
export function discoveryText(text: string): string {
  return (
    redactServerPaths(redactBotText(text).text)
      .replaceAll(BOT_TEXT_LEFT_OUT, '〔已隐藏敏感内容〕')
      // Unquoted local folder names may contain spaces beyond the initial match.
      .replace(/(?:[a-zA-Z]:)?\[redacted:path\][^\r\n)\]）】。，；、`"'<>{}|]*/gu, '〔本机文件〕')
      .replace(/!?\[([^\]\n]*)\]\(〔本机文件〕\)/gu, '$1（本机文件）')
  )
}
