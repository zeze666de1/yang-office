import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { MarkdownPreviewBody } from '@/components/editor/markdown-preview/render-tree/MarkdownPreviewBody'
import { exceedsMarkdownRichModeSizeLimit } from '@/components/editor/markdown/render-mode/markdown-rich-size-limit'
import {
  applyMarkdownPreviewSearchHighlights,
  clearMarkdownPreviewSearchHighlights,
  setActiveMarkdownPreviewSearchMatch,
  type MarkdownPreviewSearchInstance
} from '@/components/editor/markdown-preview/search/markdown-preview-search'
import { findTextMatchRanges } from '../../../../shared/text-search/text-match-ranges'
import type { Delivery } from '../../../../shared/yang-deliveries'
import { GameArt } from './illustration'
import { LegacyReview } from './LegacyReview'
import { proofMarkdownComponents as components } from './workshop/PaperMarkdown'

type Proof = { row: Delivery; markdown: boolean }

export default function TextProofReader(props: Proof) {
  const [revision, refresh] = useState(0)
  const { id, room } = props.row
  return (
    <Snapshot
      key={JSON.stringify([room, id, revision])}
      {...props}
      reload={() => refresh((n) => n + 1)}
    />
  )
}

function Snapshot({ row, markdown, reload }: Proof & { reload: () => void }) {
  const [copy, setCopy] = useState<Delivery>()
  const [failed, setFailed] = useState(false)
  const { id, room } = row
  useEffect(() => {
    let active = true
    async function load() {
      const result = await window.api.yangDeliveries?.({ action: 'preview', id, textInRoom: room })
      if (!active) {
        return
      }
      const content = result?.find((r) => r.id === id && r.room === room)
      if (content?.previewText == null) {
        setFailed(true)
      } else {
        setCopy(content)
      }
    }
    void load().catch(() => {
      if (active) {
        setFailed(true)
      }
    })
    return () => {
      active = false
    }
  }, [id, room])
  if (failed) {
    return (
      <p role="alert">
        无法读取该留版。请关闭后定位这一版，核对文件是否完整、编码是否支持及大小是否在 10 MB 内。
      </p>
    )
  }
  const text = copy?.previewText
  if (text === undefined) {
    return <p role="status">正在读取这一版…</p>
  }
  if (!text) {
    return <p>这份留版是空文件。</p>
  }
  if (copy?.integrity === 'legacy') {
    return (
      <>
        <LegacyReview row={copy} reload={reload} />
        <Reader text={text} markdown={false} />
      </>
    )
  }
  return <Reader text={text} markdown={markdown} />
}

export function Reader({ text, markdown }: { text: string; markdown: boolean }) {
  const t = useTranslate()
  const body = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, search] = useState('')
  const [index, select] = useState(0)
  const [source, showSource] = useState(false)
  const [excerpt, setExcerpt] = useState('')
  const { canCopy, copyText, status } = useClipboardTextCopyFeedback(excerpt)
  const rich = markdown && !exceedsMarkdownRichModeSizeLimit(text)
  const formatted = rich && !source
  const [matches, setMatches] = useState<(Range | { start: number; end: number })[]>([])
  const instance = useRef<MarkdownPreviewSearchInstance>({})
  useEffect(() => {
    const root = body.current
    if (!root) {
      return
    }
    const update = () => {
      const selection = window.getSelection()
      setExcerpt(
        selection && root.contains(selection.anchorNode) && root.contains(selection.focusNode)
          ? selection.toString()
          : ''
      )
    }
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])
  useEffect(() => {
    const element = body.current
    const key = instance.current
    if (!element) {
      return
    }
    const scan = () => {
      // A long plain manuscript is one text node. Allocate a live Range only for its active hit.
      setMatches(
        formatted
          ? applyMarkdownPreviewSearchHighlights(key, element, query, { documentOnly: true })
          : findTextMatchRanges(text, query)
      )
      select(0)
    }
    scan()
    const observer = new MutationObserver(scan)
    if (formatted && query) {
      observer.observe(element, { subtree: true, childList: true })
    }
    return () => {
      observer.disconnect()
      clearMarkdownPreviewSearchHighlights(key)
    }
  }, [formatted, query, text])
  useEffect(() => {
    const match = matches[index]
    const node = body.current?.firstChild
    const viewport = body.current?.parentElement
    if (!match || !node || !viewport) {
      return
    }
    const range = match instanceof Range ? match : document.createRange()
    if (!(match instanceof Range)) {
      if (!(node instanceof Text) || node.length < match.end) {
        return
      }
      range.setStart(node, match.start)
      range.setEnd(node, match.end)
    }
    setActiveMarkdownPreviewSearchMatch(instance.current, [range], 0, { scrollIntoView: false })
    const rect = range.getBoundingClientRect()
    viewport.scrollBy({
      top: rect.top - viewport.getBoundingClientRect().top - viewport.clientHeight / 2,
      behavior: 'instant'
    })
  }, [matches, index])
  const move = (by: number) => {
    if (matches.length) {
      select((i) => (i + by + matches.length) % matches.length)
    }
  }
  return (
    <div
      className="yo-reader flex min-h-0 flex-auto flex-col"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
          event.preventDefault()
          event.stopPropagation()
          input.current?.select()
        }
      }}
    >
      <div className="yo-reader-find flex flex-wrap items-center gap-1">
        <GameArt name="search" size={23} />
        <Input
          ref={input}
          aria-label="查找正文"
          placeholder="查找正文"
          maxLength={400}
          className="h-8 min-w-28 flex-1"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.stopPropagation()
              move(event.shiftKey ? -1 : 1)
            }
          }}
        />
        <span className="min-w-12 text-center text-xs tabular-nums" role="status">
          {query ? (matches.length ? `${index + 1}/${matches.length}` : '未找到') : ''}
        </span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!matches.length}
          onClick={() => move(-1)}
        >
          上一处
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!matches.length}
          onClick={() => move(1)}
        >
          下一处
        </Button>
        {rich && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              showSource(!source)
              setExcerpt('')
            }}
          >
            {source ? '看排版' : '看原文'}
          </Button>
        )}
      </div>
      <div className="markdown-preview scrollbar-sleek min-h-0 flex-auto overflow-auto">
        <div
          ref={body}
          className={
            formatted
              ? 'markdown-body select-text'
              : 'select-text whitespace-pre-wrap break-words text-sm leading-7'
          }
        >
          {formatted ? <MarkdownPreviewBody content={text} components={components} /> : text}
        </div>
      </div>
      <div className="yo-reader-foot flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {markdown && !rich ? '长稿以原文显示。' : ''}选中段落即可复制摘录。
          {formatted
            ? t(
                'yangOffice.chat.previewLinks',
                'This preview shows links and images as text. For files shared in the group, choose “Open working draft” in the receipts panel when available.'
              )
            : ''}
        </p>
        <Button
          type="button"
          size="sm"
          data-copy-state={status}
          onMouseDown={(e) => e.preventDefault()}
          disabled={!canCopy}
          onClick={() => void copyText()}
        >
          <GameArt name={status === 'copied' ? 'check' : 'file'} size={20} />
          {status === 'copied' ? '已复制' : status === 'failed' ? '复制失败，请重试' : '复制摘录'}
        </Button>
      </div>
    </div>
  )
}
