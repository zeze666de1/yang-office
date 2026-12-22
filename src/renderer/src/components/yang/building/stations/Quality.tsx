import { ArrowLeftRight, BookmarkPlus, FileClock, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useDeskField } from './draft'
import { Edition, type StationProps } from './editions'

export type Reading = { id: string; edition: string; page: string; quote: string }
const blank = (id = ''): Reading => ({ id, edition: '', page: '', quote: '' })
const tidy = (s: string) => s.normalize('NFKC').trim().toLowerCase()

function Folio({
  label,
  rows,
  side,
  replace,
  other
}: {
  label: string
  rows: StationProps['rows']
  side: Reading
  replace: (value: Reading) => void
  other: string
}) {
  const row = rows.find((r) => r.id === side.id)
  const next =
    row &&
    rows.find((r) => r.id !== other && r.filename === row.filename && r.recorded > row.recorded)
  return (
    <div className="min-w-0 space-y-2 rounded-lg border bg-card p-3">
      <Edition
        label={label}
        value={side.id}
        rows={rows}
        set={(id) => replace(blank(id))}
        exclude={other}
      />
      {next && (
        <Button size="xs" variant="outline" onClick={() => replace(blank(next.id))}>
          <FileClock />
          同名新稿 · 重新定位
        </Button>
      )}
      <div className="ys-row ys-folio">
        <label>
          原件版号
          <Input
            aria-label={`${label}版号`}
            placeholder="例如 V2.1"
            maxLength={60}
            disabled={!row}
            value={side.edition}
            onChange={(e) => replace({ ...side, edition: e.target.value })}
          />
        </label>
        <label>
          页码或段落
          <Input
            aria-label={`${label}位置`}
            placeholder="例如 第 3 页"
            maxLength={90}
            disabled={!row}
            value={side.page}
            onChange={(e) => replace({ ...side, page: e.target.value })}
          />
        </label>
      </div>
      <Textarea
        aria-label={`${label}原句`}
        placeholder={`从${label}摘录有疑问的原话`}
        maxLength={450}
        rows={3}
        disabled={!row}
        value={side.quote}
        onChange={(e) => replace({ ...side, quote: e.target.value })}
      />
    </div>
  )
}

export function Quality({ scope, rows, initial, attach }: StationProps) {
  const [left, setLeft] = useDeskField(scope, 'left', blank(initial))
  const [right, setRight] = useDeskField(scope, 'right', blank())
  const [question, ask] = useDeskField(scope, 'question', '')
  const [finding, change] = useDeskField(scope, 'finding', '说法不同')
  const pair = [left, right]
  const both = left.id !== right.id && pair.every((s) => rows.some((d) => d.id === s.id))
  const locked = both && pair.every((s) => s.edition.trim())
  const matching = locked && tidy(left.edition) === tidy(right.edition)
  const status = !locked ? '版号待核' : matching ? '所填版号相同' : '版号不同，先找配套稿'
  const ready = both && pair.every((r) => r.page.trim() && r.quote.trim())
  function clip() {
    if (!ready) {
      return
    }
    const line = (label: string, r: Reading) =>
      `${label} · ${r.edition.trim() || '版号待核'} · ${r.page.trim()}「${r.quote.trim()}」`
    attach({
      title: `疑问签 · ${status} · ${finding}`,
      body: [
        line('讲师稿', left),
        line('投屏稿', right),
        question.trim() || '请核对以上两处原话，给出修订意见。',
        matching ? '按这两份留版核实，修改后把配套版交回原话题。' : '先核实配套版本，再判断内容。'
      ].join('\n'),
      ids: [left.id, right.id]
    })
    ask('')
  }
  return (
    <section className="space-y-2" aria-label="双稿核对">
      <header className="flex flex-wrap items-center gap-2">
        <ScanSearch className="size-4" />
        <b className="text-sm">{status}</b>
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          onClick={() => {
            setLeft(right)
            setRight(left)
            ask('')
          }}
        >
          <ArrowLeftRight />
          对调两稿
        </Button>
      </header>
      <p className="text-xs text-muted-foreground">
        各选一份留版，按原件填版号、位置和原话。换稿后，旧签仍指向当时的两份原件。
      </p>
      <div className="ys-pair">
        <Folio
          label="讲师稿"
          rows={rows}
          side={left}
          other={right.id}
          replace={(v) => {
            if (left.id !== v.id) {
              ask('')
            }
            setLeft(v)
          }}
        />
        <Folio
          label="投屏稿"
          rows={rows}
          side={right}
          other={left.id}
          replace={(v) => {
            if (right.id !== v.id) {
              ask('')
            }
            setRight(v)
          }}
        />
      </div>
      <div className="ys-row">
        <select
          aria-label="疑问类型"
          className="yo-select"
          value={finding}
          onChange={(e) => change(e.target.value)}
        >
          {['说法不同', '有漏项', '页序不同', '数字不同', '版号待核', '投屏看不清'].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <Input
          className="min-w-0 flex-1"
          aria-label="疑问说明"
          placeholder="想请质审核对哪一点？"
          value={question}
          onChange={(e) => ask(e.target.value)}
          maxLength={280}
        />
        <Button disabled={!ready} size="sm" onClick={clip}>
          <BookmarkPlus />
          夹疑问签
        </Button>
      </div>
    </section>
  )
}
