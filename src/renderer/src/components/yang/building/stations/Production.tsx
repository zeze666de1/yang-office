import { useState } from 'react'
import { BadgePlus, Crosshair, FlaskConical, Ruler } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeChatMediaMarks } from '@/components/native-chat/media/notes/NativeChatMediaMarks'
import type {
  NativeChatNoteMark,
  NativeChatMediaNote
} from '@/components/native-chat/media/notes/native-chat-media-notes'
import { imageFile, usePicture } from '../use-picture'
import { useDeskField } from './draft'
import { Edition, type StationProps } from './editions'

function onImage(mark: NativeChatNoteMark) {
  const pct = (n: number) => `${Math.round(n * 1000) / 10}%`
  const origin = `从图左上角起，向右 ${pct(mark.x)}、向下 ${pct(mark.y)}`
  return mark.kind === 'pin' ? origin : `${origin}，框宽 ${pct(mark.width)}、高 ${pct(mark.height)}`
}

export function Production({ scope, rows, initial, clips, attach }: StationProps) {
  const [primary, pick] = useDeskField(scope, 'primary', initial ?? '')
  const [prior, compare] = useDeskField(scope, 'prior', '')
  const [mark, place] = useDeskField(scope, 'mark', undefined)
  const [part, identify] = useDeskField(scope, 'part', '')
  const [planned, design] = useDeskField(scope, 'planned', '')
  const [actual, record] = useDeskField(scope, 'actual', '')
  const [status, flip] = useDeskField(scope, 'status', '待实物试装')
  const [question, write] = useDeskField(scope, 'question', '')
  const row = rows.find((r) => r.id === primary)
  const old = rows.find((r) => r.id === prior)
  const picture = usePicture(row)
  const [bad, fail] = useState('')
  const visible = picture?.url && bad !== primary
  const notes = clips.flatMap<NativeChatMediaNote>((clip, i) =>
    clip.mark && clip.ids[0] === primary
      ? [{ id: String(i), number: i + 1, mark: clip.mark, text: clip.title }]
      : []
  )
  const draft = mark ? { id: 'draft', number: clips.length + 1, text: part, mark } : null
  const ready =
    !!row &&
    (!prior || !!old) &&
    !!part.trim() &&
    !!(question.trim() || planned.trim() || actual.trim()) &&
    (!mark || visible) &&
    (status !== '实物试装未通过' || !!actual.trim())
  function clear() {
    place(undefined)
    identify('')
    design('')
    record('')
    write('')
    flip('待实物试装')
  }
  function clip() {
    if (!row || !ready) {
      return
    }
    attach({
      title: `测试牌 · ${part.trim()} · ${status}`,
      body: [
        `原图或样件「${row.filename}」`,
        old ? `旧样「${old.filename}」` : '',
        mark ? `图上标注 · ${onImage(mark)}` : '',
        planned.trim() ? `图纸要求 · ${planned.trim()}` : '',
        actual.trim() ? `试装记录（手填） · ${actual.trim()}` : '未附实物数据',
        question.trim()
      ]
        .filter(Boolean)
        .join('\n'),
      ids: old ? [row.id, old.id] : [row.id],
      mark
    })
    clear()
  }
  return (
    <section aria-label="试样台" className="space-y-3">
      <div className="ys-pair">
        <Edition
          label="原图或样件"
          rows={rows}
          value={primary}
          exclude={prior}
          set={(id) => {
            pick(id)
            clear()
          }}
        />
        <Edition
          label="旧样"
          rows={rows}
          value={prior}
          exclude={primary}
          hint="可选同话题旧样"
          set={(id) => {
            compare(id)
            record('')
            flip('待实物试装')
          }}
        />
      </div>
      {row && imageFile.test(row.filename) && (
        <div className="yo-display rounded-lg border p-3 text-xs">
          {picture?.url && visible ? (
            <>
              <div className="grid min-h-24 place-items-center px-2 pt-4">
                <div className="ys-plate relative max-w-full">
                  <img
                    draggable={false}
                    className="block h-auto max-h-60 w-auto max-w-full"
                    alt={row.filename}
                    src={picture.url}
                    onError={() => fail(primary)}
                  />
                  <NativeChatMediaMarks
                    key={primary}
                    notes={notes}
                    pending={draft}
                    selectedId={draft?.id ?? null}
                    annotating
                    onPlace={place}
                    onOpen={(id) => {
                      if (id !== 'draft') {
                        const clip = clips[Number(id)]
                        if (clip?.mark) {
                          toast(clip.title, { description: clip.body })
                        }
                      }
                    }}
                    onMove={(id, next) => {
                      if (id === 'draft') {
                        place(next)
                      }
                    }}
                  />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1 bg-card p-1">
                <span className="min-w-0 flex-1">
                  {mark ? onImage(mark) : '点一下标部位，拖动可圈出一块。'}
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => place(mark ? undefined : { kind: 'pin', x: 0.5, y: 0.5 })}
                >
                  <Crosshair />
                  {mark ? '撤下标记' : '标记中心'}
                </Button>
              </div>
            </>
          ) : (
            <p role="status">
              {picture?.problem ??
                (bad === primary ? '预览无法显示，请定位原件。' : '正在调取留版…')}
            </p>
          )}
        </div>
      )}
      <div className="ys-pair">
        <Input
          aria-label="打样部位"
          placeholder="部件、图号或页码"
          maxLength={100}
          value={part}
          onChange={(e) => identify(e.target.value)}
        />
        <label className="flex min-w-0 items-center gap-1">
          <Ruler className="size-4 shrink-0" />
          <Input
            aria-label="图纸要求"
            placeholder="图纸要求，带上单位"
            maxLength={150}
            value={planned}
            onChange={(e) => design(e.target.value)}
          />
        </label>
      </div>
      <Input
        aria-label="实物试装记录"
        placeholder="实物测得的尺寸、日期和现象，没试过就留空"
        maxLength={220}
        value={actual}
        onChange={(e) => record(e.target.value)}
      />
      <Textarea
        rows={2}
        aria-label="打样改法"
        placeholder="哪里容易失效，下一次打算怎么试？"
        maxLength={400}
        value={question}
        onChange={(e) => write(e.target.value)}
      />
      <div className="ys-row">
        <FlaskConical className="size-4 shrink-0" />
        <select
          className="yo-select"
          aria-label="测试牌状态"
          value={status}
          onChange={(e) => flip(e.target.value)}
        >
          {['待实物试装', '图纸待核', '数字检查有疑问', '实物试装未通过'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <Button size="sm" disabled={!ready} onClick={clip}>
          <BadgePlus />
          挂测试牌
        </Button>
      </div>
      {status === '实物试装未通过' && !actual.trim() && (
        <p className="text-xs text-muted-foreground">请填实物试装记录。</p>
      )}
    </section>
  )
}
