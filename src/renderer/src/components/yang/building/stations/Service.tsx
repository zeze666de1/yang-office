import { useEffect, useEffectEvent, useState } from 'react'
import { AlarmClock, BellRing, BookmarkPlus, Footprints, Pause, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import PlayRoom, { type PlayPerson, type PlayRoomProps } from '../../play'
import { avatarFor } from '../../growth/profile'
import { useBuilding } from '../preferences'
import { useDeskField } from './draft'
import { Edition, type StationProps } from './editions'

const stages = [
  { id: 'bell', name: '前台迎客', role: '接待员', stand: [33, 54] },
  { id: 'cart', name: '行李交接', role: '行李员', stand: [68, 67] },
  { id: 'keys', name: '递交房卡', role: '前台同事', stand: [24, 74] },
  { id: 'clock', name: '回访确认', role: '回访人', stand: [70, 41] }
] as const

const fresh = () => stages.map(() => ({ actor: '', speech: '', page: '', teach: '', play: '' }))
export type Rehearsal = ReturnType<typeof fresh>
const minutes = (s: string) => (s ? `${s} 分` : '未填')

export function Service({ scope, rows, members, outfits, initial, attach }: StationProps) {
  const { quick } = useBuilding()
  const [guide, selectGuide] = useDeskField(scope, 'guide', initial ?? '')
  const [slides, selectSlides] = useDeskField(scope, 'slides', '')
  const [lines, update] = useDeskField(scope, 'lines', fresh())
  const [index, select] = useDeskField(scope, 'index', 0)
  const [session, restart] = useState(0)
  const [running, run] = useState(false)
  const [arrived, reach] = useState(false)
  const [focus, walk] = useState<PlayRoomProps['focus']>()
  const selected = stages[index]
  const line = lines[index]
  const who = (i: number) => members.find((p) => p.id === lines[i].actor)
  const unattended = stages.filter((_, i) => !who(i))
  const actors = new Map<string, PlayPerson>()
  for (const i of [index, ...stages.keys()]) {
    const person = who(i)
    if (person && !actors.has(person.id)) {
      const outfit = outfits?.get(person.id)
      actors.set(person.id, {
        id: person.id,
        name: person.name,
        department: person.department,
        activity: stages[i].role,
        stand: stages[i].stand,
        avatar: outfit?.avatar ?? avatarFor(person),
        uniform: outfit?.uniform,
        accessory: outfit?.accessory,
        fairy: person.profile.employment === 'temporary'
      })
    }
  }

  function fill(key: keyof typeof line, value: string) {
    run(false)
    update(lines.map((s, i) => (i === index ? { ...s, [key]: value } : s)))
  }
  function visit(i: number, auto = false) {
    select(i)
    reach(false)
    run(auto)
    walk({ itemId: stages[i].id, token: performance.now() })
  }
  function stopAt(id: string) {
    if (id === 'plan') {
      visit(0, true)
      return
    }
    const i = stages.findIndex((stage) => stage.id === id)
    if (i === -1) {
      run(false)
      return
    }
    select(i)
    reach(true)
    if (id !== focus?.itemId || !who(i) || i === stages.length - 1) {
      run(false)
    }
  }
  const advance = useEffectEvent(() => visit(index + 1, true))
  useEffect(() => {
    if (!running || !arrived || index === stages.length - 1) {
      return
    }
    const timer = window.setTimeout(advance, 1800)
    return () => window.clearTimeout(timer)
  }, [running, arrived, index])
  const written = lines.some(
    (s) => s.speech.trim() || s.actor || s.page.trim() || s.play || s.teach
  )
  const ids = [guide, slides].filter(Boolean)
  const valid = ids.every((id) => rows.some((r) => r.id === id))
  function clip() {
    attach({
      title: `接待走位 · ${unattended.length ? `${unattended.length} 处空岗` : '四段已排人'}`,
      ids,
      actors: [...actors.keys()],
      body: [
        ...[guide, slides].map((id, i) => {
          const row = rows.find((r) => r.id === id)
          return row ? `${i ? '投屏稿' : '讲师稿'}「${row.filename}」` : ''
        }),
        ...stages.map((s, i) => {
          const v = lines[i]
          return [
            `${i + 1}. ${s.name} · ${s.role} · ${who(i)?.name ?? '空岗，待补人'}`,
            v.page.trim(),
            v.speech.trim(),
            v.teach || v.play ? `计划讲解 ${minutes(v.teach)}，实操 ${minutes(v.play)}` : ''
          ]
            .filter(Boolean)
            .join(' · ')
        })
      ]
        .filter(Boolean)
        .join('\n')
    })
  }
  return (
    <section className="space-y-3" aria-label="前台演练">
      <div className="ys-pair">
        <Edition
          label="讲师稿"
          rows={rows}
          value={guide}
          exclude={slides}
          set={selectGuide}
          hint="没稿也能排练"
        />
        <Edition
          label="投屏稿"
          rows={rows}
          value={slides}
          exclude={guide}
          set={selectSlides}
          hint="可选对应投屏稿"
        />
      </div>
      <div className="ys-rehearsal">
        <div className="min-w-0">
          <div className="aspect-[3/2] overflow-hidden rounded-lg">
            <PlayRoom
              key={session}
              rehearsal
              roomKey="service"
              roomId="practice/service"
              quiet={quick}
              focus={focus}
              people={[...actors.values()]}
              onAction={stopAt}
              onPerson={(id) => {
                run(false)
                const i = lines.findIndex((s) => s.actor === id)
                if (i !== -1) {
                  select(i)
                  reach(true)
                }
              }}
              onBubble={() => run(false)}
              onExit={() => {
                walk(undefined)
                run(false)
                reach(false)
                select(0)
                restart(session + 1)
              }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <Button size="sm" onClick={() => (running ? run(false) : visit(0, true))}>
              {running ? <Pause /> : <BellRing />}
              {running ? '停一停' : '按铃走一遍'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => visit((index + 1) % stages.length)}>
              <Footprints />
              {index === stages.length - 1 ? '回到前台' : '走下一段'}
            </Button>
          </div>
          <div className="mt-2 text-xs text-muted-foreground" aria-live="polite">
            {arrived && !who(index)
              ? `${selected.name}没人接应。选一位同事，或夹签请牵头人补位。`
              : arrived && line.speech.trim()
                ? `${who(index)?.name} · ${line.speech}`
                : '你来扮客人，点站点排人，遇到空岗会停下。'}
          </div>
        </div>
        <div className="min-w-0 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            {stages.map((stage, i) => (
              <button
                key={stage.id}
                type="button"
                className="ys-stop"
                aria-pressed={i === index}
                onClick={() => visit(i)}
              >
                <strong>
                  {i + 1} · {stage.name}
                </strong>
                <span className="block truncate">{who(i)?.name || '空岗'}</span>
              </button>
            ))}
          </div>
          <label className="flex min-w-0 items-center gap-1 text-xs">
            <UserRound className="size-4 shrink-0" />
            <select
              className="yo-select min-w-0 flex-1"
              aria-label={`${selected.name}排位`}
              value={who(index)?.id ?? ''}
              onChange={(e) => fill('actor', e.target.value)}
            >
              <option value="">{selected.role} · 暂时空岗</option>
              {members.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.department}
                </option>
              ))}
            </select>
          </label>
          <Input
            value={line.page}
            aria-label="稿件位置"
            placeholder="讲师稿段落 / 投屏页"
            maxLength={100}
            onChange={(e) => fill('page', e.target.value)}
          />
          <Textarea
            value={line.speech}
            rows={2}
            maxLength={300}
            aria-label="这一段怎么说"
            placeholder="写这段接待原话或要改的地方"
            onChange={(e) => fill('speech', e.target.value)}
          />
          <div className="flex items-center gap-1 text-xs">
            <AlarmClock className="size-4 shrink-0" />
            {(['teach', 'play'] as const).map((key) => (
              <label className="min-w-0 flex-1" key={key}>
                {key === 'teach' ? '讲解' : '实操'}（分）
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={line[key]}
                  onChange={(e) => {
                    if (Number(e.target.value) >= 0) {
                      fill(key, e.target.value)
                    }
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="ys-row">
        <span className="flex-1 text-xs">
          {unattended.length
            ? `还缺 · ${unattended.map((s) => s.name).join('、')}`
            : '四段已排好人，按铃可以连走。'}
        </span>
        <Button size="sm" onClick={clip} disabled={!written || !valid}>
          <BookmarkPlus />
          夹走位签
        </Button>
      </div>
    </section>
  )
}
