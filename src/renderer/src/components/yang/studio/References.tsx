import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { imageFile, usePicture } from '../building/use-picture'
import { GameArt } from '../illustration'
import type { WorkAttachment } from '../works'
import { keepSelectedImage, maxPictures } from './reference-images'

function Thumbnail({ row }: { row: Delivery }) {
  const image = usePicture(row)
  return image?.url ? <img src={image.url} alt="" /> : <GameArt name="image" size={30} />
}

export function References({
  rows,
  value,
  busy,
  loading,
  change
}: {
  rows: readonly Delivery[]
  value: WorkAttachment[]
  busy: boolean
  loading: (value: boolean) => void
  change: (items: WorkAttachment[]) => void
}) {
  const [query, search] = useState('')
  const [open, expand] = useState(false)
  const [error, report] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const pictures = rows.filter((r) => imageFile.test(r.filename))
  const choices = pictures.filter((p) =>
    [p.filename, p.author].some((s) =>
      s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
    )
  )
  function remove(id: string) {
    change(value.filter((a) => a.id !== id))
  }
  return (
    <>
      <div className="ys-row">
        <input
          ref={picker}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/gif,image/webp"
          aria-label="从本机选参考图"
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file || busy || value.length >= maxPictures) {
              return
            }
            loading(true)
            report('')
            await keepSelectedImage(file)
              .then((image) => change([...value, image]))
              .catch((err: unknown) => {
                report(err instanceof Error ? err.message : '没能留下这张图，请换一张试试。')
              })
              .finally(() => loading(false))
          }}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy || value.length >= maxPictures}
          onClick={() => picker.current?.click()}
        >
          <GameArt name="attach" size={21} />
          {busy ? '正在附图…' : '附参考图'}
        </Button>
        <Button variant="outline" size="sm" aria-expanded={open} onClick={() => expand(!open)}>
          <GameArt name="image" size={21} />
          {open ? '收起留版' : '从成品柜选'}
        </Button>
        {value.map((item) => (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            key={item.id}
            aria-label={`移除参考图 · ${item.label}`}
            onClick={() => remove(item.id)}
          >
            <span className="truncate">{item.label}</span>
            <GameArt name="close" size={16} />
          </Button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {open && (
        <div className="ys-references">
          {!!pictures.length && <p>留版只能随原话题交办。跨群参考请用本机选图。</p>}
          {!!pictures.length && (
            <Input
              value={query}
              aria-label="查找已留版参考图"
              placeholder="搜成品柜里的图片或作者"
              onChange={(e) => search(e.target.value)}
            />
          )}
          {choices.slice(0, 10).map((row) => {
            const active = value.some((a) => a.id === row.id)
            return (
              <button
                type="button"
                key={row.id}
                aria-pressed={active}
                disabled={busy || (!active && value.length >= maxPictures)}
                onClick={() => {
                  if (active) {
                    remove(row.id)
                  } else {
                    change([...value, { id: row.id, label: row.filename, version: row.id }])
                  }
                }}
              >
                <Thumbnail row={row} />
                <span>
                  {row.filename}
                  <small>
                    {row.author} · {new Date(row.recorded).toLocaleString('zh-CN')}
                  </small>
                </span>
                {active && <GameArt name="check" size={19} />}
              </button>
            )
          })}
          {!choices.length && (
            <p>{query ? '换个名字试试。' : '成品柜还没有留版图片。也可以在原群使用附件。'}</p>
          )}
        </div>
      )}
    </>
  )
}
