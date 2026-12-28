import { useEffect, useRef, useState } from 'react'
import { DraftingCompass, FlaskConical, Handshake, Lightbulb, PencilLine } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { isReleased, projectOf } from '../../../../../shared/yang-company/directory'
import { Choice, Field, Problem, explain, hint, row } from '../company/elements'
import { assignment, commission, type Intent } from './commission'
import type { Workshop, WorkshopItem } from './use-workshop'
import type { Navigate } from '../building/places'
import { failedUse, teachingReference, toolRecords } from './improvement'
import { lendingRooms, workerLabel } from './trial-rooms'
import { paperOwner } from './use-daily-paper'
import type { Setting } from './preferences'

export type Destinations = {
  onPerson: (id: string) => void
  onProject: (id: string) => void
  go?: Navigate
}

export function Workpad({
  store,
  item,
  initial,
  onPerson,
  onProject
}: Destinations & { store: Workshop; item: WorkshopItem; initial?: Setting['open'] }) {
  const { bot, company } = store
  const paper = item.id.startsWith('paper:')
  const { people, bots, directory } = company
  const peers = people.filter(
    (p) => p.seated && p.id !== bot?.id && bots.some((b) => b.id === p.id && !b.paused)
  )
  const [intent, setIntent] = useState<Intent | undefined>(() =>
    !bot ||
    bot.paused ||
    item.unavailable ||
    item.needsOwner ||
    (initial === 'lend' && !peers.length)
      ? undefined
      : initial
  )
  const [samples, setSamples] = useState<Record<string, string>>({})
  const [destination, setDestination] = useState<string>()
  const [note, setNote] = useState('')
  const [borrower, setBorrower] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  if (!bot) {
    return null
  }
  const chosen =
    intent === 'lend' ? peers.find((p) => p.id === borrower) : people.find((p) => p.id === bot.id)
  const recipient = bots.find((b) => b.id === chosen?.id)
  const lending = intent === 'lend'
  const targets = lending ? lendingRooms(company, recipient?.id) : []
  const address = destination ?? store.threadId ?? store.room?.id
  const selected = targets.find((t) => t.id === address)
  const room = lending ? selected?.room : store.room
  const threadId = lending ? selected?.threadId : store.threadId
  const project = room && projectOf(directory, room)
  const group = threadId ? room?.threads?.find((t) => t.id === threadId) : room
  const inRoom = group?.members.some((m) => m.botId === recipient?.id)
  const released = !!(project && room && recipient && isReleased(project, room, recipient.id))
  const design = intent === 'design' || intent === 'play'
  // A different borrower or project starts with its own blank sample, even while the source stays open.
  const key = JSON.stringify([intent, recipient?.id, room?.id, threadId])
  const text = design ? note : (samples[key] ?? '')
  const records = toolRecords(item, bot.id)
  const failure = failedUse(records[0]) ? records[0] : undefined
  const prior = records.find(
    (r) => !failedUse(r) && (!r.turn.outcome || r.turn.outcome === 'success') && !!r.answer
  )
  const method = lending && !failure ? teachingReference(prior) : ''
  const brief = [text.trim(), method].filter(Boolean).join('\n')
  const blocked =
    pending ||
    bot.paused ||
    company.state !== 'ready' ||
    !recipient ||
    recipient.paused ||
    (!design && (!!item.unavailable || !!item.needsOwner || !text.trim()))
  const groupBlocked = !inRoom || released || !!project?.archivedAt || !!room?.remoteMembers?.length
  async function write(direct: boolean) {
    if (!recipient || !intent || request.current || blocked || (!direct && groupBlocked)) {
      return
    }
    if (paper && !paperOwner(item.id.slice('paper:'.length))) {
      setError('日报已更新，请先核对今天的原稿。')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)
    try {
      await commission(
        { company, room, threadId },
        recipient,
        direct,
        assignment(item, intent, brief),
        controller.signal
      )
      if (!controller.signal.aborted) {
        toast.success('已放进原会话草稿，核对材料后再发送。')
        if (direct) {
          onPerson(recipient.id)
        } else if (room) {
          onProject(threadId ?? room.id)
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(explain(err))
      }
    }
    request.current = null
    if (!controller.signal.aborted) {
      setPending(false)
    }
  }
  const actions = [
    ['try', item.history?.some((r) => r.trial) ? '换份材料再试' : '拿个样件试试', FlaskConical],
    ['lend', '借给同事', Handshake],
    ['design', '提个新形象', DraftingCompass],
    ['play', '提个新玩法', Lightbulb]
  ] as const
  return (
    <section className="space-y-2 border-t pt-3">
      <div className={row}>
        {actions.map(([action, label, Icon]) => {
          if ((action === 'try' || action === 'lend') && (item.unavailable || item.needsOwner)) {
            return null
          }
          if (paper && action !== 'try' && action !== 'lend') {
            return null
          }
          if (action === 'lend' && !peers.length) {
            return null
          }
          return (
            <Button
              key={action}
              size="sm"
              variant={intent === action ? 'secondary' : 'outline'}
              aria-pressed={intent === action}
              disabled={pending}
              onClick={() => {
                setIntent(intent === action ? undefined : action)
                setError(null)
              }}
            >
              <Icon />
              {label}
            </Button>
          )
        })}
      </div>
      {intent && (
        <div className="space-y-3 rounded-lg border bg-background p-3">
          {intent === 'lend' && (
            <Choice
              label="借给谁试一回"
              value={chosen?.id ?? ''}
              options={peers.map((p) => [
                p.id,
                `${workerLabel(p)}${item.candidates?.includes(p.id) ? ' · 目录匹配' : ' · 先核适用范围'}`
              ])}
              onChange={(id) => {
                if (pending) {
                  return
                }
                setBorrower(id)
                setDestination(undefined)
                setError(null)
              }}
            />
          )}
          {lending && targets.length > 0 && (
            <Choice
              label="借到哪个项目或话题"
              value={selected?.id ?? ''}
              options={targets.map((t) => [t.id, t.label])}
              onChange={(id) => {
                if (pending) {
                  return
                }
                setDestination(id)
                setError(null)
              }}
            />
          )}
          {lending && (
            <p className={hint}>
              每个项目单独填样件，只带工具名和本次说明。不会复制原项目材料或账号。
              {method && prior && `可对照来源群第 ${prior.post.sequence} 条，预览交接要求。`}
            </p>
          )}
          {!design && failure && (
            <div className={row}>
              <span className={hint}>
                上次没有成功。先看卡点，写清这次换了什么。条件没变就别重跑。
              </span>
              <Button size="xs" variant="outline" onClick={() => onProject(failure.room)}>
                看原群第 {failure.post.sequence} 条
              </Button>
            </div>
          )}
          <Field
            label={
              design
                ? '想让同事提什么建议？'
                : paper
                  ? '试哪一招？写下做法和可用样件'
                  : '拿什么试？把样件和要比的地方写在一起'
            }
          >
            <Textarea
              rows={3}
              disabled={pending || (lending && !recipient)}
              maxLength={800}
              value={text}
              placeholder={
                design
                  ? '写下平时最费事的一步，也可以让同事自己提。'
                  : paper
                    ? '例如用样稿测试目录对照法，标出缺页和重复页。'
                    : '写文件名、可用副本或要比较的内容，附件可在原会话里补。'
              }
              onChange={(event) => {
                if (design) {
                  setNote(event.target.value)
                } else {
                  const value = event.target.value
                  setSamples((before) => ({ ...before, [key]: value }))
                }
                setError(null)
              }}
            />
          </Field>
          <p className="text-xs leading-relaxed">
            {recipient &&
              (design
                ? `请${recipient.name}向${intent === 'design' ? '品牌与空间' : '数智工程'}部门提议。`
                : paper
                  ? `交给${recipient.name}比一比，不附原稿。`
                  : `交给 ${
                      recipient.name
                    } 对照现有办法。群内只传工具名，指定技能文件请用单聊里的「插入技能」。`)}
          </p>
          <details className="text-xs">
            <summary className="cursor-pointer font-medium">预览委托内容</summary>
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere leading-relaxed">
              {assignment(item, intent, brief)}
            </p>
          </details>
          <p className={hint}>
            {room && !groupBlocked
              ? `${lending ? '接收群' : '原群'} · ${room.name}${
                  threadId ? ` / ${botGroupRoomLabel(room, threadId)}` : ''
                }。群草稿会附上原生分工说明。`
              : !recipient
                ? '先选一位同事。'
                : '选一个在办群或话题，也可以只交给本人单聊。'}
            试用记录从接收群的回帖和交付柜核对，单聊结果留在单聊。
          </p>
          <Problem message={error} />
          <div className={row}>
            {!groupBlocked && (
              <Button size="sm" disabled={blocked} onClick={() => void write(false)}>
                <PencilLine />
                填进群草稿
              </Button>
            )}
            <Button
              size="sm"
              variant={groupBlocked ? 'default' : 'outline'}
              disabled={blocked}
              onClick={() => void write(true)}
            >
              填进单聊草稿
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => setIntent(undefined)}
            >
              收起
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
