import { useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { box, explain, heading, hint, Problem, row } from './elements'

export function ProjectFiles({ room, open }: { room: BotGroup; open: (id: string) => void }) {
  const bridge = window.api?.yangDeliveries
  const [files, setFiles] = useState<Delivery[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const ids = JSON.stringify([room.id, ...(room.threads ?? []).map((t) => t.id)])
  useEffect(() => {
    if (!bridge) {
      return
    }
    const rooms = new Set<string>(JSON.parse(ids))
    let live = true
    setFiles(null)
    setError(null)
    void bridge({ action: 'list' })
      .then((entries) => {
        if (live) {
          setFiles(entries.filter((f) => rooms.has(f.room)))
        }
      })
      .catch((err) => {
        if (live) {
          setError(explain(err))
        }
      })
    return () => {
      live = false
    }
  }, [bridge, ids, version])
  if (!bridge) {
    return null
  }
  return (
    <section className={box}>
      <div className={row}>
        <h4 className={heading}>项目交付柜</h4>
        <Button size="xs" variant="ghost" onClick={() => setVersion((v) => v + 1)}>
          刷新留版
        </Button>
      </div>
      <Problem message={error} />
      {!error && !files && <p className={hint}>读取留版记录…</p>}
      {files?.length === 0 && <p className={hint}>本项目暂无留版。可在原群收件后回看。</p>}
      {files?.map((file) => (
        <article className="space-y-1 border-t pt-2" key={file.id}>
          <div className={row}>
            <strong className="min-w-0 flex-1 text-sm">{file.filename}</strong>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void bridge({ action: 'reveal', id: file.id }).catch((err) =>
                  setError(explain(err))
                )
              }
            >
              <FolderOpen /> 定位这一版
            </Button>
          </div>
          <div className={row}>
            <span className={hint}>
              {file.author} · {new Date(file.recorded).toLocaleString('zh-CN')} ·{' '}
              {file.adopted === null ? '未确认采用' : '本人已采用'}
            </span>
            <Button size="xs" variant="ghost" onClick={() => open(file.room)}>
              来源会话
            </Button>
          </div>
        </article>
      ))}
    </section>
  )
}
