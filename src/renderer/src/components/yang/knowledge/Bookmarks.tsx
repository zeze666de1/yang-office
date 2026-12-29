import { useEffect, useState } from 'react'
import type {
  KnowledgeBookmark,
  KnowledgeSource,
  KnowledgeTarget
} from '../../../../../shared/yang-knowledge'
import { Button } from '@/components/ui/button'
import { request } from './request'

export function Bookmarks({
  target,
  sources,
  revision,
  refresh
}: {
  target: KnowledgeTarget
  sources: KnowledgeSource[]
  revision: number
  refresh: () => void
}) {
  const [items, setItems] = useState<KnowledgeBookmark[]>([])
  const [open, setOpen] = useState<{ id: string; text: string }>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { personId, projectId, taskId } = target
  useEffect(() => {
    let live = true
    void request({ personId, projectId, taskId, action: 'bookmarks' }).then((r) => {
      if (live) {
        setItems(r.action === 'bookmarks' ? r.items : [])
        setProblem(r.action === 'bookmarks' ? '' : '暂时无法获取书签。')
        setOpen(undefined)
      }
    })
    return () => {
      live = false
    }
  }, [personId, projectId, taskId, revision])
  async function act(item: KnowledgeBookmark, action: 'reopen' | 'unpin') {
    if (action === 'reopen' && item.id === open?.id) {
      setOpen(undefined)
      return
    }
    setBusy(true)
    setOpen(undefined)
    setProblem('')
    const reply = await request({
      personId,
      projectId,
      taskId: item.taskId,
      sourceId: item.sourceId,
      id: item.id,
      action
    })
    if (reply.action === 'read') {
      setOpen({ id: item.id, text: reply.text })
    } else if (reply.action === 'saved') {
      refresh()
    } else {
      setProblem('原版已变更、不可用或授权已失效。可重新检索并确认新版。')
    }
    setBusy(false)
  }
  if (!items.length && !problem) {
    return null
  }
  return (
    <section className="space-y-2 border-t pt-2">
      <h3 className="font-semibold">我的书签</h3>
      {items.map((i) => (
        <article key={i.id} className="space-y-1 break-all">
          <div>{i.title}</div>
          <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            <span className="min-w-0 font-medium text-foreground empty:hidden">
              {sources.find((source) => source.id === i.sourceId)?.name}
            </span>
            <span className="min-w-0">
              {i.taskId ? '任务' : '项目'} · {i.shared ? '自动引用' : '手动查看'} · {i.reference}
            </span>
          </div>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(i, 'reopen')}>
            {i.id === open?.id ? '收起' : '回原库核对'}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(i, 'unpin')}>
            移除书签
          </Button>
          {open?.id === i.id && (
            <p className="scrollbar-sleek max-h-64 overflow-auto whitespace-pre-wrap select-text">
              {open.text}
            </p>
          )}
        </article>
      ))}
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
    </section>
  )
}
