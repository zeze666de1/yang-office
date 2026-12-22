import { useState } from 'react'
import { BookOpen, Lightbulb, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { receiptLabel } from '../chat/room-receipts'
import { hint, row } from '../company/elements'
import type { Navigate } from '../building/places'
import type { Workshop } from './use-workshop'
import { roomRows, type WorkshopItem } from './history'
import { improvementTag, maintenanceEntry, managerReceipt, type Suggestion } from './improvement'

type Props = {
  item: WorkshopItem
  store: Workshop
  personId: string
  go: Navigate
  plan: Suggestion
}

export function Improvement({ item, store, personId, go, plan }: Props) {
  const { room, threadId, company } = store
  const entry = maintenanceEntry(company, item, personId, threadId ?? room?.id, plan)
  const tag = improvementTag(item, personId, plan)
  const desk = company.directory.projects.find(
    (project) => project.kind === 'maintenance' && !project.archivedAt
  )
  const separate =
    desk && desk.groupId !== store.main?.id && desk.groupId !== (threadId ?? room?.id)
  const coordination = separate ? company.groups.find((g) => g.id === desk.groupId) : undefined
  const [error, setError] = useState<string | null>(null)
  const original = useBotGroupTranscript(coordination, undefined, !!coordination, setError)
  const evidence = [...store.rows, ...roomRows(original.data, coordination?.id)]
  const existing = managerReceipt(company, evidence, tag)
  const record = plan.record
  const files = record && 'files' in record ? record.files : []
  const sample = files.find((f) => f.adopted != null) ?? files[0]
  const group = record && company.groups.find((g) => g.id === record.post.groupId)
  const groupId = entry.groupId
  return (
    <section className="yw-idea min-w-0 space-y-2 rounded-lg border p-3 text-xs">
      <h4 className={`${row} font-semibold`}>
        <Lightbulb className="size-4" />
        {plan.title}
      </h4>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span className={hint}>
          {record ? `${record.turn.botName} · ${plan.reason}` : `工具设置 · ${plan.reason}`}
        </span>
        {record && (
          <Button
            size="xs"
            className="min-w-0 max-w-full"
            variant="ghost"
            onClick={() => go('group', { projectId: record.room })}
          >
            <span className="truncate">
              {group?.name || '原群'} · 第 {record.post.sequence} 条
            </span>
          </Button>
        )}
        {sample && (
          <Button
            size="xs"
            className="min-w-0 max-w-full"
            variant="outline"
            onClick={() => go('gallery', { projectId: sample.room, itemId: sample.id })}
          >
            <span className="truncate">看样件 · {sample.filename}</span>
          </Button>
        )}
      </div>
      {plan.excerpt && (
        <blockquote className="border-l-2 pl-2 leading-relaxed wrap-anywhere">
          {plan.excerpt}
          <span className={`${hint} block`}>原群报修会带上这句，换群后由你选要不要带。</span>
        </blockquote>
      )}
      <p className="leading-relaxed">{plan.action}</p>
      {existing ? (
        <Button
          size="xs"
          variant="outline"
          onClick={() => go('group', { projectId: existing.room })}
        >
          看原工务申请 · 第 {existing.post.sequence} 条 · {receiptLabel(existing.turn)}
        </Button>
      ) : (
        <>
          <details className={hint}>
            <summary className="cursor-pointer">看分工 · 设计出图，工务接动作，原部门试用</summary>
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{entry.description}</p>
          </details>
          <div className={row}>
            <Button
              size="sm"
              variant="outline"
              onClick={() => go('maintenance', { entry, personId, projectId: groupId })}
            >
              <Wrench />
              带去请总经理审批
            </Button>
            {record && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => go('knowledge', { personId, projectId: groupId })}
              >
                <BookOpen />
                查以前的办法
              </Button>
            )}
          </div>
          <p className={hint}>
            {error && '工务群暂时读不到。'}
            工务间可改分工、核对原群后再发。
          </p>
        </>
      )}
    </section>
  )
}
