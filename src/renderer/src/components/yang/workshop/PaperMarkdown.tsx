import { useState } from 'react'
import type { Components } from 'react-markdown'
import { Button } from '@/components/ui/button'
import { MarkdownPreviewBody } from '@/components/editor/markdown-preview/render-tree/MarkdownPreviewBody'
import { exceedsMarkdownRichModeSizeLimit } from '@/components/editor/markdown/render-mode/markdown-rich-size-limit'

// A local document has no browsing context. Never resolve links or request embedded assets.
export const proofMarkdownComponents: Components = {
  a: ({ children }) => <span>{children}</span>,
  img: ({ alt }) => <span className="text-muted-foreground">〔{alt || '图片'}〕</span>,
  source: () => null,
  video: () => null,
  audio: () => null,
  input: ({ checked }) => <span>{checked ? '☑' : '☐'}</span>
}

export default function PaperMarkdown({ text }: { text: string }) {
  const [source, showSource] = useState(false)
  const rich = !exceedsMarkdownRichModeSizeLimit(text)
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">
          {rich ? '链接和图片仅显示文字。' : '长稿以原文显示。'}
        </span>
        {rich && (
          <Button type="button" size="xs" variant="outline" onClick={() => showSource(!source)}>
            {source ? '看排版' : '看原文'}
          </Button>
        )}
      </div>
      <div className="markdown-preview scrollbar-sleek max-h-[min(36vh,18rem)] min-w-0 select-text overflow-auto overscroll-contain rounded-lg border bg-background p-3 text-sm leading-relaxed wrap-anywhere text-foreground">
        {rich && !source ? (
          <div className="markdown-body min-w-0 wrap-anywhere">
            <MarkdownPreviewBody content={text} components={proofMarkdownComponents} />
          </div>
        ) : (
          <p className="whitespace-pre-wrap">{text}</p>
        )}
      </div>
    </div>
  )
}
