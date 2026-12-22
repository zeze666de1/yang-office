import { useState } from 'react'
import type { KnowledgeSource, KnowledgeScope } from '../../../../../shared/yang-knowledge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { request } from './request'

export function WriteBack({
  source,
  scope,
  busy,
  setBusy
}: {
  source: KnowledgeSource
  scope: KnowledgeScope
  busy: boolean
  setBusy: (v: boolean) => void
}) {
  const [draft, setDraft] = useState('')
  const [receipt, setReceipt] = useState('')
  async function submit() {
    if (busy || (!source.hubWriter && !draft.trim())) {
      return
    }
    setBusy(true)
    setReceipt('')
    const target = { ...scope, sourceId: source.id }
    const reply = await request(
      source.hubWriter
        ? { ...target, action: 'submit' }
        : { ...target, action: 'write', text: draft }
    )
    if (reply.action === 'write') {
      setReceipt(
        `回执 ${reply.receipt} · ${reply.verified ? '检索与原文回读一致' : '已提交，原库索引或回读尚未核实，请勿重复提交'}`
      )
      setDraft('')
    } else if (reply.action !== 'cancelled') {
      setReceipt(
        reply.action === 'error' && reply.reason === 'unconfirmed'
          ? '未能核实提交结果，请先到原库核对，避免重复写入。'
          : '提交未完成，请核对原库权限、增量格式及编号。'
      )
    }
    setBusy(false)
  }
  return (
    <details className="space-y-2 border-t pt-3">
      <summary className="cursor-pointer break-all">写回到 {source.name}</summary>
      {source.hubWriter ? (
        <p className="text-xs text-muted-foreground">
          仅提交原工程内已审定的单库普通增量。编号必须全部在授权范围内。原网关负责校验和更新索引。
        </p>
      ) : (
        <Textarea
          className="my-3"
          aria-label="写回内容"
          value={draft}
          maxLength={16000}
          disabled={busy}
          placeholder="确认后将提交输入内容，并在同一来源检索核实"
          onChange={(e) => {
            setDraft(e.target.value)
            setReceipt('')
          }}
        />
      )}
      <Button
        disabled={busy || (!source.hubWriter && !draft.trim())}
        variant="outline"
        onClick={() => void submit()}
      >
        {source.hubWriter ? '选择原库增量文件' : '确认写回'}
      </Button>
      <p role="status" className="mt-2 break-all">
        {receipt}
      </p>
    </details>
  )
}
