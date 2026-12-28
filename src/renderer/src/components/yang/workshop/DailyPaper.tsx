import { Suspense, useState, type ReactNode } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { GameArt } from '../illustration'
import { markdownPlainText } from '../../../../../shared/markdown/markdown-plain-text'
import { hint, row } from '../company/elements'
import { dateLabel } from '../history/reader'
import { useDailyPaper } from './use-daily-paper'

const PaperMarkdown = lazy(() => import('./PaperMarkdown'))

/** Quote the lead from the same redacted edition the reader opens. No second request or bot turn. */
export function PaperLead({ text }: { text: string }) {
  const lines = text
    .slice(0, 2048)
    .split(/\r?\n/)
    .map((line) => line.trim())
  const lead =
    lines.find((line) => line.startsWith('**') && line.includes('**', 2)) ??
    lines.find((line) => !line.startsWith('#') && /[。！？.!?]$/u.test(line)) ??
    lines.find((line) => !!line && !line.startsWith('#'))
  const excerpt = lead && markdownPlainText(lead)
  return excerpt ? (
    <p className="line-clamp-2 text-sm leading-relaxed wrap-anywhere" data-testid="yang-paper-lead">
      <b>发现岗摘报 · </b>
      {excerpt}
    </p>
  ) : null
}

export function PaperContents({ text }: { text: string }) {
  return (
    <Suspense
      fallback={
        <p className="scrollbar-sleek max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere">
          {text}
        </p>
      }
    >
      <PaperMarkdown text={text} />
    </Suspense>
  )
}

export function DailyPaper({
  revision,
  today,
  trial
}: {
  revision: number
  today: string
  trial?: (version: string) => ReactNode
}) {
  const [trying, setTrying] = useState<string>()
  const { ready, message, linked, enabled, result, open, show, pending, load } = useDailyPaper(
    today,
    revision
  )
  if (!enabled) {
    return <p className={hint}>{message}</p>
  }
  return (
    <section
      className="min-w-0 space-y-2 rounded-lg border bg-card/90 p-2 text-card-foreground"
      aria-label="本机日报"
      aria-busy={pending}
    >
      <div className={row}>
        <GameArt name="book" size={26} />
        <b>本机原稿</b>
        {ready ? (
          <Button
            size="sm"
            variant="ghost"
            surface="office"
            aria-expanded={open}
            onClick={() => show(!open)}
          >
            {open ? '收起原稿' : '读今日原稿'}
          </Button>
        ) : (
          <span role="status">{message}</span>
        )}
        {ready && trial && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={trying === ready.version && open}
            onClick={() => {
              if (show(true)) {
                setTrying(trying === ready.version && open ? undefined : ready.version)
              }
            }}
          >
            {trying === ready.version && open ? '收起试用' : '试一招'}
          </Button>
        )}
        {ready && <span className={hint}>{ready.day}.md</span>}
        <Button
          className="ml-auto"
          size="xs"
          variant="outline"
          disabled={pending}
          onClick={() => void load({ action: 'pick' })}
        >
          <GameArt name="folder" size={19} />
          {linked ? '换文件夹' : '选日报文件夹'}
        </Button>
        {linked && (
          <Button
            size="xs"
            variant="ghost"
            disabled={pending}
            onClick={() => void load({ action: 'forget' })}
            title="保留原稿，只移除这个来源"
          >
            取消关联
          </Button>
        )}
      </div>
      {ready && !open && <PaperLead text={ready.text} />}
      {!linked && result && (
        <p className={hint}>选择已有的本机文件夹，每天只读当天的 {today}.md，不发到群里。</p>
      )}
      {ready && open && (
        <article className="space-y-2" data-testid="yang-discovery-issue">
          <div className={row}>
            <span className={hint}>
              文件修改于 {dateLabel(ready.modified)} · 已隐藏本机路径和敏感字段
            </span>
            <Button
              size="xs"
              variant="outline"
              disabled={pending}
              onClick={() => void load({ action: 'reveal', version: ready.version })}
            >
              定位原件
            </Button>
          </div>
          <PaperContents key={ready.version} text={ready.text} />
          {trying === ready.version && trial && (
            <>
              <p className={hint}>把想试的一招和可用样件写在下面。只带你填的内容，原稿留在本机。</p>
              {trial(ready.version)}
            </>
          )}
        </article>
      )}
    </section>
  )
}
