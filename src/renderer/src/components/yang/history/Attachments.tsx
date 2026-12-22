import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { HistoryBridge, HistoryFile } from '../../../../../shared/yang-history'
import { GameArt } from '../illustration'
import { pageText } from './reader'

const states = {
  current: '',
  changed: '与迁入时不同',
  missing: '原路径已找不到文件',
  outside: '迁入时未核实这个位置',
  blocked: '暂时无法确认原文件位置'
}

type Props = {
  files: HistoryFile[]
  botId: string
  revision: string
  at: number
  read: HistoryBridge
}

function Attachment({
  initial,
  botId,
  revision,
  at,
  read
}: Omit<Props, 'files'> & { initial: HistoryFile }) {
  const [file, setFile] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const available = file.state === 'current' || file.state === 'changed'
  async function locate() {
    setBusy(true)
    try {
      const result = await read({
        botId,
        revision,
        window: { kind: 'reveal', at, slot: file.slot }
      })
      if (result.status === 'file' && result.botId === botId && result.file.slot === file.slot) {
        setFile(result.file)
        setNotice(
          result.file.state === 'current' || result.file.state === 'changed' ? '已请求定位' : ''
        )
      } else {
        setNotice(
          result.status === 'changed' ? pageText.changed : '当前无法定位，请重新查找这封信。'
        )
      }
    } catch {
      setNotice('暂时无法定位，稍后再试。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="flex flex-wrap items-center gap-1.5">
      <div className="min-w-0 flex-1 basis-32">
        <strong className="block text-xs [overflow-wrap:anywhere]">{file.name}</strong>
        <span role="status" className="text-xs">
          {[states[file.state], notice].filter(Boolean).join(' · ')}
        </span>
      </div>
      {available && (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => void locate()}>
          {busy ? '正在核对…' : '在文件夹中显示'}
        </Button>
      )}
    </li>
  )
}

export function Attachments({ files, ...props }: Props) {
  return (
    <section aria-label="本条回复的附件" className="ga-scroll mt-2 p-2">
      <div className="yh-controls mb-1">
        <GameArt name="book" size={18} />
        原路径的现存版本 · 只定位，不运行
      </div>
      <ul className="space-y-2">
        {files.map((file) => (
          <Attachment key={file.slot} initial={file} {...props} />
        ))}
      </ul>
    </section>
  )
}
