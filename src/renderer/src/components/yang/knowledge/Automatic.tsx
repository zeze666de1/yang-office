import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { KnowledgeSource, KnowledgeTarget } from '../../../../../shared/yang-knowledge'
import { preference, preferenceKey } from './context'

type Props = { target: KnowledgeTarget; sources: KnowledgeSource[]; selected: string[] }

function Rule({
  target,
  sources,
  selected,
  mode,
  changed
}: Props & { mode: 'person' | 'project'; changed?: () => void }) {
  const [saved, setSaved] = useState(() => preference(target, mode))
  const [query, setQuery] = useState(saved.query ?? '')
  const [status, setStatus] = useState('')
  const label = mode === 'project' ? '项目群' : '员工单聊'
  function update(action: 'save' | 'disable' | 'inherit') {
    try {
      const key = preferenceKey(target, mode)
      if (action === 'inherit') {
        localStorage.removeItem(key)
      } else {
        localStorage.setItem(
          key,
          JSON.stringify(action === 'disable' ? [] : { ids: selected, query: query.trim() })
        )
      }
      const latest = preference(target, mode)
      setSaved(latest)
      changed?.()
      setQuery(latest.query ?? '')
      setStatus(
        action === 'inherit'
          ? '已恢复项目设置。'
          : action === 'disable'
            ? '已关闭自动检索。'
            : '已保存。'
      )
    } catch {
      setStatus('无法保存本机偏好。')
    }
  }
  const active = sources.filter((s) => (saved.unset ? s.intentDefault : saved.ids.includes(s.id)))
  const names = active.map((s) => s.name)
  return (
    <div className="space-y-2 border-t py-2">
      <p className="break-words text-xs">
        {label} · {names.join('、') || '未开启'}
        {names.length > 0 &&
          (saved.query
            ? ` · ${saved.query}`
            : active.some((s) => s.kind === 'federated')
              ? ' · 按任务匹配本机方法'
              : ' · 仅使用指定检索词')}
      </p>
      <Input
        aria-label={`${label}固定检索词`}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setStatus('')
        }}
        maxLength={500}
        placeholder="可选，固定使用一项通用方法时填写关键词"
      />
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={!selected.length || selected.length > 4}
          onClick={() => update('save')}
        >
          使用勾选来源
        </Button>
        <Button size="sm" variant="ghost" onClick={() => update('disable')}>
          关闭检索
        </Button>
        {target.taskId && (
          <Button size="sm" variant="ghost" onClick={() => update('inherit')}>
            继承项目
          </Button>
        )}
      </div>
      <p role="status" className="text-xs">
        {status}
      </p>
    </div>
  )
}
export function Automatic(props: Props) {
  const [, refresh] = useState(0)
  const saved = preference(props.target, 'project')
  const active = props.sources.filter((s) =>
    saved.unset ? s.intentDefault : saved.ids.includes(s.id)
  )
  return (
    <details>
      <summary className="cursor-pointer">
        <span>{props.target.taskId ? '本次任务' : '本项目'}的自动引用</span>
        <span className="ml-2 text-xs text-muted-foreground">
          项目群检索 · {active.length ? active.map((s) => s.name).join('、') : '已关闭'}
        </span>
      </summary>
      <p className="my-2 text-xs text-muted-foreground">
        最多选 4
        个允许分享的来源。留空时按交办内容在本机联邦库匹配一条方法。外部来源只接收你指定的固定词。摘录会进入会话，任务设置优先。关闭检索不影响已允许分享的书签。
      </p>
      <Rule {...props} mode="project" changed={() => refresh((v) => v + 1)} />
      <Rule {...props} mode="person" />
    </details>
  )
}
