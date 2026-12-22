import { useEffect, useState } from 'react'
import type {
  HistoryBridge,
  HistoryRequest,
  HistoryResult
} from '../../../../../shared/yang-history'

export const pageText = {
  missing: '这台电脑还没有迁入旧私聊。原群记录可从群里翻看。',
  unavailable: '当前档案里无法确认这位同事，暂不显示旧信。',
  'no-journal': '迁入时没有可读的私聊记录。原群仍可查看。',
  invalid: '旧档无法读取。请核对这次迁入的只读文件。',
  changed: '旧档刚刚变动，请重新打开再查看。',
  failed: '暂时没能读取旧档，稍后再试。'
}

const clock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
export function dateLabel(at: number | null) {
  return at === null ? '时间未记录' : clock.format(at)
}

type Args = Omit<HistoryRequest, 'botId'>
type Answer = { id: string; request: Args; value: Exclude<HistoryResult, { status: 'file' }> }

export function useLetters(id: string, read: HistoryBridge, request: Args) {
  const [last, setLast] = useState<Answer | null>(null)
  useEffect(() => {
    let visible = true
    void read({ botId: id, ...request }).then(
      (value) => {
        if (visible) {
          const unrelated = value.status === 'file' || (value.status === 'ok' && value.botId !== id)
          setLast({ id, request, value: unrelated ? { status: 'unavailable' } : value })
        }
      },
      () => {
        if (visible) {
          setLast({ id, request, value: { status: 'failed' } })
        }
      }
    )
    return () => {
      visible = false
    }
  }, [id, read, request])
  return last?.id === id && last.request === request ? last.value : null
}
