import { useEffect, useRef, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { usePicture } from '../building/use-picture'
import { useOfficeInbox } from '../chat/inbox-store'
import { useCompany } from '../company/roster'
import { DeliveryVersion } from '../DeliveryVersion'
import { GameArt } from '../illustration'
import { useSpace } from '../space'
import {
  appendWorksFeedback,
  getWorksProgress,
  submitWorksRequest,
  useWorkOrders,
  workStatusLabel,
  worksEntry,
  type WorkTarget
} from '../works'
import { findPiece } from '../works/site'
import { deliverySource, deliveryTarget, sameOriginal, sameTarget } from './targets'
import { markText, readMark, sameRoomFrame, type Mark } from './annotation'
import { Original } from './Original'
import { References } from './References'
import { QuickFit } from './QuickFit'
import { prepareRevisionDraft } from './revision-draft'
import type { ChangeDraft } from './index'
import type { StudioProps } from './StudioHost'

type Props = StudioProps & { draft: ChangeDraft; close: () => void; leave: () => void }

const SavedLook = lazy(() => import('./SavedLook'))

export default function ChangeStudio({ draft, go, place, places, people, leave, close }: Props) {
  const { deliveries } = useOfficeInbox()
  const company = useCompany()
  const space = useSpace()
  const orders = useWorkOrders()
  const { target } = draft
  const { row, changed, artwork } = deliverySource(target, deliveries)
  const image = usePicture(row)
  const here = findPiece(space, target)
  const location = here?.room.id ?? target.roomId
  const plan = here?.room ?? space.rooms.find((r) => r.id === location)
  const room = places.find((r) => r.id === location) ?? (location === place.id ? place : undefined)
  const project = row?.room ?? target.projectId ?? room?.projectId
  const channel = project ? findBotGroupRoom(company.groups, project) : undefined
  const source: WorkTarget = {
    ...target,
    ...(row ? deliveryTarget(row) : undefined),
    roomId: location,
    roomKey: here?.room.key ?? target.roomKey,
    projectId: project,
    groupId: target.groupId ?? channel?.group.id,
    threadId: target.threadId ?? channel?.threadId,
    departmentId: target.departmentId ?? room?.departmentId
  }
  const related = orders.find((order) => sameTarget(source, order.target))
  const [prior] = useState(() =>
    draft.orderId
      ? orders.find((o) => o.id === draft.orderId && sameOriginal(source, o.target))
      : related &&
          sameOriginal(source, related.target) &&
          !['complete', 'installed', 'restored'].includes(related.status)
        ? related
        : undefined
  )
  const mismatch = (!!draft.orderId && !prior) || changed
  const idea = useRef<HTMLTextAreaElement>(null)
  const [message, write] = useState(draft.description ?? '')
  const frame =
    target.kind === 'room' || target.kind === 'furniture' || target.kind === 'seat'
      ? space.revision
      : undefined
  const [selection, select] = useState<{ mark?: Mark; frame?: number }>()
  const originalMark = prior && readMark(prior.description)
  const restored =
    originalMark && prior && sameRoomFrame(prior.target, source, plan, space.revision)
      ? originalMark
      : undefined
  const shifted = !!selection?.mark && selection.frame !== frame
  const mark = shifted ? undefined : selection ? selection.mark : restored
  const [scope, setScope] = useState(draft.scope ?? prior?.scope ?? 'part')
  const initialItems = mismatch ? [] : (draft.attachments ?? prior?.attachments ?? [])
  const [items, attach] = useState(initialItems)
  const referenceRoom =
    prior?.posted?.threadId ??
    prior?.posted?.groupId ??
    source.threadId ??
    source.groupId ??
    row?.room ??
    deliveries.find((d) => items.some((a) => d.id === a.id))?.room
  const [busy, loading] = useState(false)
  const [trying, tryPart] = useState(false)
  const [error, report] = useState('')
  const [leaving, confirm] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const dirty =
    message !== (draft.description ?? '') ||
    selection !== undefined ||
    JSON.stringify(items) !== JSON.stringify(initialItems)
  const [saved, remember] = useState<string>()
  const missing = !!target.kindId && !!target.instanceId && !here
  const employee = people.find((p) => p.id === source.botId)
  const author = artwork ? `原作 · ${artwork.author}` : (employee?.name ?? row?.author)
  const View = target.kind === 'appearance' && !draft.preview ? SavedLook : Original
  const previous = orders.find((o) => o.id === (saved ?? prior?.id ?? related?.id))
  const feedback = {
    description: [mark && markText(mark), message.trim()].filter(Boolean).join('\n'),
    scope,
    attachments: items
  }
  async function draftRevision() {
    if (!artwork || pending.current || busy || mismatch || !message.trim()) {
      return
    }
    const controller = new AbortController()
    pending.current = controller
    loading(true)
    report('')
    const input = { row: artwork, rows: deliveries, ...feedback }
    await prepareRevisionDraft(input, company, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          leave()
          go('group', { projectId: artwork.room })
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          report(err instanceof Error && err.message ? err.message : '未放入草稿，意见还在这里。')
        }
      })
      .finally(() => {
        pending.current = null
        loading(false)
      })
  }
  function follow(id: string) {
    const entry = worksEntry(id)
    leave()
    go('company', { entry })
  }
  function send() {
    if (!message.trim() || saved || busy || trying) {
      return
    }
    try {
      if (draft.orderId && (!prior || !sameOriginal(prior.target, source))) {
        report('这件物品与原单不符，请回原单核对。')
        return
      }
      if (prior && getWorksProgress(prior.id)?.updatedAt !== prior.updatedAt) {
        report('原单刚有进展，意见已保留，请先核对新回执。')
        return
      }
      const order = prior
        ? appendWorksFeedback(prior.id, feedback)
        : submitWorksRequest({
            target: source,
            ...feedback,
            intent:
              draft.intent ?? (source.kind === 'seat' && source.instanceId ? 'make' : undefined)
          })
      remember(order.id)
      follow(order.id)
    } catch (err) {
      report(err instanceof Error ? err.message : '没能存下这次意见，内容仍保留在这里。')
    }
  }
  function exit() {
    pending.current?.abort()
    if (dirty && !saved) {
      confirm(true)
    } else {
      close()
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && exit()}>
      <DialogContent
        surface="yang-paper"
        data-yo-portal="studio"
        data-studio="change"
        busy={busy}
        onEscapeKeyDown={(event) => {
          if (leaving) {
            event.preventDefault()
            confirm(false)
          }
        }}
      >
        <DialogHeader>
          <GameArt name="design" size={40} />
          <DialogTitle>设计台 · {target.label}</DialogTitle>
          <DialogDescription>
            {artwork
              ? '带原图和意见回原话题，确认后再发送。'
              : prior
                ? '补到原单，保留每一轮意见和回执。'
                : '先看原样，满意后再换。'}
          </DialogDescription>
        </DialogHeader>
        <div className="ys-change scrollbar-sleek" inert={!!artwork && busy}>
          {!trying && (
            <div className="ys-tabs" role="group" aria-label="修改范围">
              <button
                type="button"
                aria-pressed={scope === 'part'}
                onClick={() => setScope('part')}
              >
                <GameArt name="pen" size={24} />
                改一点
              </button>
              <button
                type="button"
                aria-pressed={scope === 'whole'}
                onClick={() => setScope('whole')}
              >
                <GameArt name="wand" size={24} />
                重做这件
              </button>
              <button
                type="button"
                onClick={() => {
                  idea.current?.focus({ preventScroll: true })
                  idea.current?.scrollIntoView({ block: 'center' })
                }}
              >
                <GameArt name="design" size={24} />
                写想法
              </button>
            </div>
          )}
          <View
            key={frame}
            draft={draft}
            person={employee}
            picture={image?.url}
            plan={plan}
            mark={mark}
            setMark={(value) => select({ mark: value, frame })}
          >
            <div className="ys-row">
              {artwork && <DeliveryVersion row={artwork} rows={deliveries} />}
              <strong>
                {[
                  room?.title,
                  target.kind === 'appearance' ? employee?.department : author,
                  target.label
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </strong>
            </div>
            {missing && <p role="alert">原件已移走，保留意见，不会替换其他同款。</p>}
            {changed && <p role="alert">作者、话题或留版已变化，请回成品柜核对。</p>}
            {mismatch && !changed && <p role="alert">这件物品与原单不符，请回原单核对。</p>}
            {artwork && image?.problem && <p role="alert">原图无法核验，请回成品柜查看。</p>}
            {shifted && !missing && (
              <p role="alert">现场已有变化，刚画的圈已取消。文字和附件还在，可重新圈选。</p>
            )}
            {!shifted && originalMark && !restored && !mark && (
              <p>无法核对上次的画面，原圈选坐标保留在原单里。</p>
            )}
            <details className="ys-meta">
              <summary>原件与版本</summary>
              <p>编号 · {target.instanceId ?? target.id}</p>
              {target.version && target.version !== target.id && <p>原版 · {target.version}</p>}
              {target.part && <p>部位 · {target.part}</p>}
              {source.botId && <p>员工 · {source.botId}</p>}
            </details>
          </View>
          <section className="ys-note" data-fitting={trying}>
            {trying && <strong>原位试装中 · 位置和其他同款保持不变</strong>}
            {!missing && plan && (
              <QuickFit
                target={source}
                plan={plan}
                busy={busy}
                loading={loading}
                onPreview={tryPart}
              />
            )}
            {previous && (
              <div className="ys-history">
                <b>
                  第 {previous.revision} 版 · {workStatusLabel(previous.status, previous)}
                  {previous.target.version &&
                    previous.target.version !== source.version &&
                    ` · 原版 ${previous.target.version}`}
                </b>
                <p>{previous.description}</p>
                {previous.posted && (
                  <p>
                    交给{' '}
                    {people.find((p) => p.id === previous.posted?.botId)?.name ??
                      previous.posted.botId}
                  </p>
                )}
                <Button size="sm" variant="outline" onClick={() => follow(previous.id)}>
                  看原单和回执
                </Button>
              </div>
            )}
            <label className="ys-idea">
              <b>{prior ? '再补一句' : '都不对，我来说'}</b>
              <Textarea
                ref={idea}
                aria-label="说说你的想法"
                rows={4}
                value={message}
                placeholder={
                  scope === 'part'
                    ? '想改哪里？哪些地方要保留？'
                    : '说说新样子，其他同款会保持原样。'
                }
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <References
              rows={deliveries.filter(
                (d) => d.id !== artwork?.id && (!referenceRoom || d.room === referenceRoom)
              )}
              value={items}
              busy={busy}
              loading={loading}
              change={attach}
            />
            {error && !artwork && <p role="alert">{error}</p>}
          </section>
        </div>
        <footer className="ys-foot">
          {artwork && error && !leaving && <p role="alert">{error}</p>}
          {leaving ? (
            <>
              <strong>想法还没存下</strong>
              <Button size="sm" variant="outline" onClick={close}>
                放弃这次意见
              </Button>
              <Button size="sm" onClick={() => confirm(false)}>
                继续写
              </Button>
            </>
          ) : (
            <>
              {draft.onChoose && !dirty && !trying && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    close()
                    draft.onChoose?.()
                  }}
                >
                  选现成的
                </Button>
              )}
              {!artwork && (
                <span>{trying ? '关闭设计台会取消试装' : '存入工务间，交办时再发群'}</span>
              )}
              <Button size="sm" variant="outline" onClick={exit}>
                取消
              </Button>
              {!trying && (
                <Button
                  size="sm"
                  variant={artwork ? 'outline' : 'default'}
                  disabled={!message.trim() || busy || mismatch}
                  onClick={send}
                >
                  <GameArt name="mail" size={22} />
                  {prior ? '补到原单' : artwork ? '存工务单' : '存单并去交办'}
                </Button>
              )}
              {artwork && (
                <Button
                  size="sm"
                  disabled={!message.trim() || busy || mismatch || !image?.url}
                  onClick={() => void draftRevision()}
                >
                  <GameArt name="pen" size={22} />
                  带回原群草稿
                </Button>
              )}
            </>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  )
}
