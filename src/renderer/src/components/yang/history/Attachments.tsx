import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type {
  HistoryBridge,
  HistoryFile,
  HistoryFileIntent
} from '../../../../../shared/yang-history'
import { GameArt } from '../illustration'
import { pageText } from './reader'

const states = {
  current: '',
  changed: '文件内容已变，现存文件不是迁入时的原件',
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
  const canVerify = initial.state === 'current' || initial.state === 'changed'
  async function locate(intent?: HistoryFileIntent) {
    setBusy(true)
    setNotice('')
    try {
      const result = await read({
        botId,
        revision,
        window: { kind: 'reveal', at, slot: file.slot, intent }
      })
      if (result.status === 'file' && result.botId === botId && result.file.slot === file.slot) {
        setFile(result.file)
        if (result.file.state === 'changed') {
          setNotice(result.file.revealed ? '已请求定位现存文件' : '未定位')
        } else if (result.file.state === 'current') {
          setNotice(result.file.revealed ? '已核验原件，已请求定位' : '已核验，与原件一致')
        }
      } else {
        setNotice(
          result.status === 'changed' ? pageText.changed : '当前无法定位，请重新查找这封信。'
        )
      }
    } catch {
      setNotice('暂时无法定位，稍后再试。')
    }
    setBusy(false)
  }
  return (
    <li className="flex flex-wrap items-center gap-1.5">
      <div className="min-w-0 flex-1 basis-32">
        <strong className="block text-xs [overflow-wrap:anywhere]">{file.name}</strong>
        <span role="status" className="text-xs">
          {[states[file.state], notice].filter(Boolean).join(' · ')}
        </span>
      </div>
      {file.state === 'current' && (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => void locate()}>
          {busy ? '正在核对…' : '在文件夹中显示'}
        </Button>
      )}
      {canVerify && file.state !== 'current' && (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => void locate('verify')}>
          {busy ? '正在核对…' : '重新核验原件'}
        </Button>
      )}
      {file.state === 'changed' && (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => void locate('existing')}>
          定位现存文件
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
          <Attachment
            key={JSON.stringify([props.botId, props.revision, file.slot])}
            initial={file}
            {...props}
          />
        ))}
      </ul>
    </section>
  )
}
