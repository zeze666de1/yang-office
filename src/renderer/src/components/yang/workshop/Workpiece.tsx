import { useState } from 'react'
import { Frame, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Choice, hint, row } from '../company/elements'
import { imageFile, usePicture } from '../building/use-picture'
import type { Navigate } from '../building/places'
import type { Workshop, WorkshopItem } from './use-workshop'
import { setShortcut, type Setting } from './preferences'
import { retainedPicture } from './facility'
import { trialRooms } from './trial-rooms'

type Props = {
  personId: string
  item: WorkshopItem
  store: Workshop
  setting?: Setting
  go?: Navigate
}

export function Workpiece({ personId, item, store, setting, go }: Props) {
  const [shown, setShown] = useState(false)
  const [selected, select] = useState<{ id: string; adopted: number | null }>()
  const [action, choose] = useState<Setting['open'] | 'view'>()
  const { company, room, threadId, deliveries } = store
  const person = company.people.find((p) => p.id === personId)
  const group = threadId ?? room?.id
  const pinned = setting?.mode === 'pin'
  const rebind =
    shown && pinned && room && group !== setting.projectId
      ? trialRooms([room]).find((target) => target.id === group)
      : undefined
  const initial = action ?? setting?.open ?? 'view'
  const original = retainedPicture(setting, deliveries ?? [])
  const pictures = (deliveries ?? []).filter((d) => imageFile.test(d.filename))
  const matching = new Set(item.history?.flatMap((r) => r.files.map((f) => f.id)))
  const rank = (f: (typeof pictures)[number]) =>
    matching.has(f.id) ? 0 : f.room === group ? 1 : f.adopted ? 2 : 3
  const sorted = pictures.sort((a, b) => rank(a) - rank(b) || b.recorded - a.recorded)
  const id = selected?.id ?? original?.id ?? '-'
  const active = sorted.find((file) => file.id === id)
  const stale = !!selected && id !== '-' && (!active || active.adopted !== selected.adopted)
  const preview = usePicture(shown ? (stale ? undefined : active) : original)
  const blocked = stale || (!!active && !preview?.url)
  function close() {
    select(undefined)
    choose(undefined)
    setShown(false)
  }

  function place(reset: boolean, rebindTo?: string) {
    if (!reset && blocked) {
      return
    }
    const picture = reset
      ? undefined
      : !selected
        ? setting?.picture
        : active
          ? { id: active.id, adopted: active.adopted != null }
          : undefined
    const saved = setShortcut(personId, item, 'pin', {
      // Existing shortcuts can be unbound. Only new ones default to the current trial room.
      projectId: rebindTo ?? (setting ? setting.projectId : group),
      picture,
      open: initial === 'view' ? undefined : initial
    })
    if (!saved) {
      toast('仅在当前窗口记住这次摆放。')
    } else {
      toast.success('工位快捷项已更新。没有改工具、重跑工作或更改采用。')
    }
    close()
  }

  return (
    <section className="space-y-2">
      <div className={row}>
        <Button
          size="xs"
          variant="outline"
          aria-expanded={shown}
          onClick={() => (shown ? close() : setShown(true))}
        >
          <Frame />
          {pinned ? '换工位外观和动作' : '摆到工位上'}
        </Button>
        {pinned && !shown && preview?.url && original && (
          <img
            className="size-9 shrink-0 rounded-md border object-contain"
            src={preview.url}
            alt={original.filename}
          />
        )}
        {pinned && (
          <span className={`${hint} min-w-0 flex-1 wrap-anywhere`}>
            {person?.department} ·{' '}
            {original?.filename ?? (setting.picture ? '原图待核，先用通用图标' : '通用图标')}
          </span>
        )}
      </div>
      {shown && (
        <div className="min-w-0 space-y-2 rounded-lg border bg-background p-3">
          <Choice
            label="下次点这件工具，先做什么"
            value={initial}
            options={[
              ['view', '翻看工具和来历'],
              ['try', '展开试用，等我填样件'],
              ['lend', '展开借用，等我选同事']
            ]}
            onChange={(v) => choose(v === 'try' || v === 'lend' ? v : 'view')}
          />
          <Choice
            label="挑一张交付柜里的图"
            value={stale ? '' : (active?.id ?? '-')}
            options={[
              ['-', '先用通用图标'],
              ...sorted.map((d): [string, string] => [
                d.id,
                `${d.adopted ? '已采用' : '留版'} · ${d.author} · ${d.filename} · ${new Date(d.recorded).toLocaleString('zh-CN')}`
              ])
            ]}
            onChange={(id) => {
              const file = sorted.find((row) => row.id === id)
              select({ id, adopted: file?.adopted ?? null })
            }}
          />
          {stale && (
            <p role="status" className={hint}>
              刚选的图片或采用状态已变，请重新选图。
            </p>
          )}
          {!!active && !stale && (
            <div className={row}>
              {preview?.url ? (
                <img
                  className="size-14 shrink-0 rounded-md border object-contain"
                  src={preview.url}
                  alt={active.filename}
                />
              ) : (
                <span className={hint}>{preview?.problem || '正在核对留版…'}</span>
              )}
              {go && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => go('gallery', { itemId: active.id, projectId: active.room })}
                >
                  核对这一版
                </Button>
              )}
            </div>
          )}
          <p className={hint}>
            {person?.name}
            在岗时，本排优先展示最后摆上的一件。点物件能再试或借给同事。换图只改自己的桌面，不会传到群里。
          </p>
          <div className={row}>
            <Button size="xs" onClick={() => place(false)} disabled={blocked}>
              {active ? '用这张图摆好' : '按这样摆好'}
            </Button>
            {rebind && (
              <Button
                size="xs"
                variant="secondary"
                className="h-auto max-w-full whitespace-normal wrap-anywhere"
                disabled={blocked}
                onClick={() => place(false, rebind.id)}
              >
                同时改绑到「{rebind.label}」
              </Button>
            )}
            {pinned && setting.picture && (
              <Button size="xs" variant="ghost" onClick={() => place(true)}>
                <RotateCcw />
                还原图标
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
