import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { GameArt } from '../illustration'
import { dateLabel } from '../history/reader'
import { dayOf, isDiscoveryReport, roomRows, type RoomSource } from './history'
import { PaperQuestion } from './PaperQuestion'
import { PaperContents, PaperLead } from './DailyPaper'
import { markPaperRead, useDailyPaper, usePaper } from './use-daily-paper'

const noEngineers = new Set<string>()

export type PaperNoticeProps = {
  onDiscovery: () => void
  onRoom?: () => void
  /** A verified report's original post time. Null means the loaded page had no such reply. */
  reportAt?: number | null
  transcript?: RoomSource | null
  engineers?: ReadonlySet<string>
  mode?: 'group' | 'news'
}

function latestReport(source: RoomSource | undefined | null, engineers: ReadonlySet<string>) {
  if (!source) {
    return undefined
  }
  const reports = roomRows(source, source.group.id).filter((row) =>
    isDiscoveryReport(row, engineers.has(row.turn.botId))
  )
  const latest = reports.reduce<(typeof reports)[number] | null>(
    (last, item) => (!last || item.post.createdAt > last.post.createdAt ? item : last),
    null
  )
  const sameSeat =
    latest &&
    reports.every(
      ({ turn }) => turn.botId === latest.turn.botId && turn.sessionId === latest.turn.sessionId
    )
  return { at: latest?.post.createdAt ?? null, contact: sameSeat ? latest : null }
}

function Issue({
  today,
  onDiscovery,
  onRoom,
  reportAt,
  mode = 'group',
  transcript,
  engineers = noEngineers
}: PaperNoticeProps & { today: string }) {
  const { ready, enabled, result, open, show, pending, load, message } = useDailyPaper(today)
  const hidden = usePaper((s) => s.folded)
  const report = useMemo(() => latestReport(transcript, engineers), [transcript, engineers])
  const stamp = reportAt === undefined ? report?.at : reportAt
  const posted = stamp != null && dayOf(stamp) === today
  const version = ready?.version
  const folded = !!version && hidden === version
  if (mode === 'group' && !ready) {
    return null
  }
  const toggle = () => {
    if (open && !folded) {
      if (version) {
        markPaperRead(version, true)
      }
      show(false)
    } else {
      show(true)
    }
  }
  return (
    <section
      aria-label="今日原稿"
      aria-busy={pending}
      data-testid="yang-paper-notice"
      className="ga-scroll min-w-0 shrink-0 space-y-1.5 px-3 py-2 text-xs leading-relaxed wrap-anywhere [--background:var(--yo-marble)] [--foreground:var(--yang-ink)] [--muted-foreground:var(--yo-lacquer)] [--accent:var(--yang-parchment)] [--accent-foreground:var(--yang-ink)]"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <GameArt name="book" size={folded ? 19 : 27} />
        <b>今日发现 · 本机原稿</b>
        {ready ? (
          <>
            <span title={`文件修改于 ${dateLabel(ready.modified)}（北京时间）`}>
              {dayOf(ready.modified) === today
                ? dateLabel(ready.modified).slice(-5)
                : dateLabel(ready.modified)}{' '}
              更新
            </span>
            <Button
              type="button"
              variant="link-underlined"
              size="xs-compact"
              surface="office-press"
              aria-expanded={open && !folded}
              onClick={toggle}
            >
              {open && !folded ? '收起原稿' : '读今日原稿'}
            </Button>
          </>
        ) : (
          <span role="status">{message}</span>
        )}
        {!folded && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {enabled && result && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={pending}
                onClick={() => void load({ action: 'read' })}
              >
                刷新
              </Button>
            )}
            {ready && report?.contact && (
              <PaperQuestion
                key={report.contact.turn.operationId}
                report={report.contact}
                today={today}
                version={ready.version}
              />
            )}
            {onRoom && (
              <Button type="button" variant="ghost" size="xs" onClick={onRoom}>
                回总办群
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              title="到捡宝台选一招，拿个样件试试"
              onClick={onDiscovery}
              surface="office"
            >
              去捡宝台
            </Button>
          </div>
        )}
      </div>
      {ready && !posted && !open && !folded && <PaperLead text={ready.text} />}
      {!folded && (
        <div className="flex flex-wrap items-center gap-x-2">
          <span>{ready ? `${ready.day}.md` : today} · 北京时间</span>
          {posted ? (
            <b>本群已有回帖 · 原帖 {dateLabel(stamp).slice(-5)}</b>
          ) : mode === 'news' && stamp !== undefined ? (
            <span>当前页未见今天的回帖</span>
          ) : ready ? (
            <span>仅本机阅读，未写入群聊</span>
          ) : null}
          {ready && !open && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="ml-auto"
              onClick={() => markPaperRead(ready.version, true)}
            >
              收起这版
            </Button>
          )}
        </div>
      )}
      {ready && open && !folded && (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={pending}
              onClick={() => void load({ action: 'reveal', version: ready.version })}
            >
              定位原件
            </Button>
            <span>去捡宝台挑一招试试，原稿留在本机。</span>
          </div>
          <PaperContents key={ready.version} text={ready.text} />
        </>
      )}
    </section>
  )
}

export function PaperNotice(props: PaperNoticeProps) {
  // Reset open state on the Beijing calendar boundary.
  const today = useNowSnapshot(60_000, dayOf)
  return <Issue key={today} today={today} {...props} />
}
