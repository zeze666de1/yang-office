import { usageApiForHost } from '@/store/slices/usage/usage-host'
import { getIntlLocale } from '@/i18n/i18n'
import type { UsageLine, UsageSource } from '../../../../../shared/yang-engines/ledger'

export type Range = '7d' | '30d' | '90d' | 'all'
export type Book = {
  source: UsageSource
  lines: UsageLine[]
  status: 'off' | 'error' | 'ready'
  note: string
  summary?: { cost: number | null; partial: boolean; count: number }
}
const sources = { claude: 'claudeUsage', codex: 'codexUsage', opencode: 'openCodeUsage' } as const
const limit = 1000

export async function loadBook(source: UsageSource, range: Range): Promise<Book> {
  try {
    const api = usageApiForHost({ kind: 'local' }, sources[source])
    const scan = await api.getScanState()
    if (!scan.enabled) {
      return { source, lines: [], status: 'off', note: '尚未启用用量统计' }
    }
    // Folder homes may have no Git worktree. Only exact provider session ids enter the ledger.
    // getRecentSessions already requests a throttled refresh. Read the summary from that cache.
    const recentSessions = await api.getRecentSessions({ scope: 'all', range, limit })
    const { summary, scanState } = await api.getSnapshot({ scope: 'orca', range, limit: 0 })
    if (!scanState.enabled) {
      return { source, lines: [], status: 'off', note: '统计已关闭' }
    }
    const lines: UsageLine[] = []
    for (const row of recentSessions) {
      // Claude has no independent session total. Never coerce absent components to zero.
      if (
        !('totalTokens' in row) &&
        ![row.inputTokens, row.outputTokens, row.cacheReadTokens, row.cacheWriteTokens].every(
          (n) => Number.isSafeInteger(n) && n >= 0
        )
      ) {
        continue
      }
      const cache =
        'cacheReadTokens' in row
          ? row.cacheReadTokens + row.cacheWriteTokens
          : row.cachedInputTokens
      lines.push({
        source,
        sessionId: row.sessionId,
        lastActiveAt: row.lastActiveAt,
        model: row.model,
        tokens: 'totalTokens' in row ? row.totalTokens : row.inputTokens + row.outputTokens + cache,
        input: row.inputTokens,
        output: row.outputTokens,
        cache
      })
    }
    const state = scanState.lastScanError
      ? '扫描异常，以下是缓存'
      : scanState.isScanning
        ? '正在扫描'
        : scanState.lastScanCompletedAt
          ? `更新于 ${new Date(scanState.lastScanCompletedAt).toLocaleString(getIntlLocale())}`
          : '尚未完成首次扫描'
    return {
      source,
      lines,
      status: 'ready',
      note: state + (recentSessions.length === limit ? ` · 仅最近 ${limit} 个会话` : ''),
      summary: {
        cost: summary.estimatedCostUsd,
        partial: 'hasUnpricedModels' in summary && summary.hasUnpricedModels,
        count: summary.sessions
      }
    }
  } catch {
    return { source, lines: [], status: 'error', note: '读取失败，请稍后刷新' }
  }
}
