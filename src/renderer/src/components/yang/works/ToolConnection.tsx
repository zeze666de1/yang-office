import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { openInOffice } from '../building/route'
import { updateDesk } from '../chat/inbox-store'
import { Field, explain, heading, hint, row } from '../company/elements'
import { currentSpace, useSpace } from '../space'
import type { SessionRow } from '../workshop/history'
import { useWorkshopSettings } from '../workshop/preferences'
import { useWorkshopItems } from '../workshop/use-workshop'
import { limitedWiring } from './decision'
import { canBuild, latestDecision } from './dispatch'
import { wiringCrew } from './wiring-evidence'
import type { WorkOrder } from './model'
import { requireCurrent } from './orders'
import { reviseWork } from './store'
import {
  connectTool,
  disconnectTool,
  handoff,
  previewTool,
  toolSite,
  trialFile,
  verifiedUse
} from './tool-link'

type Props = {
  order: WorkOrder
  evidence: readonly SessionRow[]
  unavailable: boolean
  run: (operation: (signal: AbortSignal) => Promise<void> | void) => Promise<void>
  refresh: (signal: AbortSignal) => Promise<WorkOrder>
}

function WiringProgress({ order, evidence }: Pick<Props, 'order' | 'evidence'>) {
  const decision = latestDecision(order)
  const receipt = wiringCrew(order)
  const reply =
    decision &&
    evidence.find(
      ({ turn, post }) =>
        turn.operationId === decision.operationId &&
        turn.sessionId === decision.sessionId &&
        turn.botId === decision.botId &&
        post.sequence === decision.sequence &&
        turn.outcome === 'success'
    )
  const approved = canBuild(order)
  const crew =
    receipt?.action === 'build'
      ? '工务已接手，尚未登记现场接线。'
      : receipt?.action === 'blocked'
        ? '工务回合受阻，尚未核实接手。'
        : receipt
          ? '工务尚未明确接手工具接线。'
          : '尚未核到工务接手回执。'
  const manager = approved
    ? '本版已获准实际接线。'
    : order.status === 'declined'
      ? '本版暂不施工。'
      : order.status === 'owner'
        ? '本版涉及底层改变，请先核对影响和还原办法。'
        : order.status === 'blocked'
          ? '本版原群回执未能核实。'
          : reply?.answer && limitedWiring(reply.answer)
            ? '经理回复限制了接线范围，未确认允许现场实际接线。'
            : reply?.answer
              ? '经理已回复，尚未核到本版明确的实际接线许可。'
              : '尚未核到总经理对本版的完整决定。'
  return (
    <div className={hint}>
      <p>
        {manager}
        {crew}
      </p>
      {approved ? (
        <p>请总经理在本版原话题交接工务。工务明确接手后，点「核对原群回执」。</p>
      ) : reply?.answer && order.status === 'review' ? (
        <p>
          请先看原群分工。要补充或改变范围，在「再补一句」写明本版允许的操作和执行人，存为下一版，重新交总经理决定。
        </p>
      ) : (
        <p>请查看原群分工，再核对原群回执。</p>
      )}
    </div>
  )
}

export function ToolConnection({ order, evidence, unavailable, run, refresh }: Props) {
  const { target, installation } = order
  const store = useWorkshopItems(target.botId, target.projectId, !!installation, !!target.botId)
  const { company, items, bot } = store
  const settings = useWorkshopSettings()
  const space = useSpace()
  const [trial, show] = useState<ReturnType<typeof previewTool>>()
  const [note, write] = useState('')
  const pending = store.loading || (target.station === 'wiring' && store.checkingTools)
  const source = useRef({ company, items, settings, pending })
  useLayoutEffect(() => {
    source.current = { company, items, settings, pending }
  }, [company, items, settings, pending])
  const preview = space === trial?.before && handoff(order) ? trial : undefined
  const active = installation?.kind === 'tool' && order.status !== 'restored'
  const enabled = !!target.botId && bot?.id === target.botId && !unavailable
  if (!target.station || !target.botId) {
    return null
  }
  let problem
  let site
  if (!pending && enabled) {
    try {
      site = toolSite(order, company, items, settings, space)
    } catch (err) {
      problem = explain(err)
    }
  }
  const use = active && site?.connected && verifiedUse(order, site.tool)
  const open = () =>
    openInOffice({
      desk: target.station,
      personId: target.botId,
      itemId: target.id,
      projectId: target.projectId
    })

  async function inspect(signal: AbortSignal, action: 'show' | 'connect' | 'test') {
    const current = await refresh(signal)
    const data = source.current
    if (data.pending || !handoff(current)) {
      throw new Error('先核对工具清单、经理批复和工务接手回执。')
    }
    const args = [data.company, data.items, data.settings] as const
    if (action === 'show') {
      show(previewTool(current, ...args))
      return
    }
    if (action === 'connect' && preview) {
      connectTool(current, preview, ...args)
      show(undefined)
      return
    }
    const here = toolSite(current, ...args, currentSpace())
    const proof = verifiedUse(current, here.tool)
    if (
      action !== 'test' ||
      !here.connected ||
      !proof ||
      !note.trim() ||
      !use ||
      use.turn.operationId !== proof.turn.operationId
    ) {
      throw new Error('未能核实本次接线后的使用记录，请在原项目另试一份副本。')
    }
    const file = trialFile(proof)
    if (file) {
      const copies = await updateDesk({ action: 'reference', id: file.id, room: proof.room })
      if (!copies.some((f) => f.id === file.id && f.sha256 === file.sha256 && f.fileReference)) {
        throw new Error('原试用件有变化，请核对留版。')
      }
    }
    requireCurrent(current, signal)
    const now = source.current
    const live = toolSite(current, now.company, now.items, now.settings, currentSpace())
    const record = verifiedUse(current, live.tool)
    const copy = record && trialFile(record)
    if (
      !live.connected ||
      record?.turn.operationId !== proof.turn.operationId ||
      copy?.id !== file?.id ||
      copy?.sha256 !== file?.sha256
    ) {
      throw new Error('接线或试用回合有变化，未记为通过。')
    }
    reviseWork(current, {
      checked: {
        at: Date.now(),
        note: note.trim(),
        operationId: proof.turn.operationId,
        room: proof.room,
        sequence: proof.post.sequence,
        deliveryId: file?.id,
        sha256: file?.sha256 ?? undefined
      },
      status: 'complete'
    })
  }

  return (
    <section aria-label="工位工具接线" className="space-y-2 border-t pt-2">
      <h4 className={heading}>工位工具接线</h4>
      <div className={row}>
        <Button size="xs" variant="outline" disabled={!enabled} onClick={open}>
          回原工具 · 换图、试用或借用
        </Button>
        <Button size="xs" variant="ghost" disabled={!enabled || pending} onClick={store.refresh}>
          重新核对工具
        </Button>
      </div>
      <p className={hint}>接线只在本人的桌椅上打开现有快捷项。试用、借用和停用都在原工具办理。</p>
      {pending && <p className={hint}>正在核对本人的工具…</p>}
      {!!problem && <p className={hint}>{problem}</p>}
      {!installation && order.posted && !handoff(order) && (
        <WiringProgress order={order} evidence={evidence} />
      )}
      {!installation &&
        handoff(order) &&
        site &&
        !preview &&
        (site.current ? (
          <p className={hint}>这张桌子已有接线，未覆盖。</p>
        ) : (
          <Button size="sm" onClick={() => void run((signal) => inspect(signal, 'show'))}>
            核对原桌和快捷项
          </Button>
        ))}
      {!!preview && !installation && (
        <>
          <p className={hint}>
            {preview.room} · 本人桌椅将打开「{preview.name}」，已核对原座位。
          </p>
          <div className={row}>
            <Button
              size="sm"
              disabled={!site || pending}
              onClick={() => void run((signal) => inspect(signal, 'connect'))}
            >
              接到本人原桌
            </Button>
            <Button size="xs" variant="ghost" onClick={() => show(undefined)}>
              取消
            </Button>
          </div>
        </>
      )}
      {active && (
        <>
          <p className={hint}>
            {site?.connected ? '已核对桌椅入口。' : '当前无法核实入口，保留接线记录。'}
          </p>
          {site?.connected &&
            !order.checked &&
            (use ? (
              <>
                <p className={hint}>
                  已核到本人接线后在原项目第 {use.post.sequence} 条的使用记录。
                </p>
                <Field label="本人工具试用记录">
                  <Textarea
                    rows={2}
                    value={note}
                    maxLength={1000}
                    onChange={(e) => write(e.target.value)}
                  />
                </Field>
                <Button
                  size="xs"
                  disabled={!note.trim()}
                  onClick={() => void run((signal) => inspect(signal, 'test'))}
                >
                  登记工具复试通过
                </Button>
              </>
            ) : (
              <p className={hint}>请本人在原项目试用副本，核对工具完成记录或试用留版后再登记。</p>
            ))}
          <Button
            size="xs"
            variant="outline"
            disabled={unavailable}
            onClick={() =>
              void run(() => {
                disconnectTool(order)
              })
            }
          >
            撤回本单接线
          </Button>
        </>
      )}
    </section>
  )
}
