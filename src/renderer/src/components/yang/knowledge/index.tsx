import { useEffect, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { copyClipboardText } from '@/lib/clipboard/copy-clipboard-text'
import { request } from './request'
import { Manager } from './manager'
import { PersonalMemory } from './Memory'
import { Bookmarks, MissingBookmarkSource } from './Bookmarks'
import { preferenceKey, preference as readPreference } from './context'
import { Automatic } from './Automatic'
import { useCompany } from '../company/roster'
import type { Destination } from '../building/places'
import { knowledgeRoom } from '../../../../../shared/yang-knowledge/room'
import { BookOpen, Database, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { WriteBack } from './WriteBack'
import type {
  KnowledgeHit,
  KnowledgeScope,
  KnowledgeTarget,
  KnowledgeSource,
  KnowledgeReply
} from '../../../../../shared/yang-knowledge'

const kindLabel = { mcp: 'MCP', employee: '员工知识', federated: '联邦索引' }
const messages = {
  unavailable: '来源不可用，请检查连接和配置。',
  expired: '引用已失效，请重新检索。',
  denied: '当前人员或项目无权访问。',
  unconfirmed: '未收到写回确认，请先到来源核实，避免重复提交。'
}

type Group = { source: KnowledgeSource; hits: KnowledgeHit[]; error?: string }
type Arrival = Pick<Destination, 'bookmark'>

function Browser({
  scope,
  sources,
  bookmark,
  taskId
}: Arrival & {
  scope: KnowledgeScope
  sources: KnowledgeSource[]
  taskId?: string
}) {
  const target = { ...scope, taskId }
  const [selected, setSelected] = useState<string[]>(() =>
    readPreference(target, 'selected').ids.filter((id) => sources.some((s) => s.id === id))
  )
  const [preference, setPreference] = useState('')
  const [revision, refresh] = useState(0)
  const [pinStatus, setPinStatus] = useState('')
  const [share, setShare] = useState(false)
  function remember(ids: string[]) {
    try {
      localStorage.setItem(preferenceKey(target, 'selected'), JSON.stringify(ids))
      setPreference(ids.length ? '已更新取用偏好。' : '已取消此项偏好。')
    } catch {
      setPreference('无法保存本机偏好。')
    }
  }
  async function pin(sourceId: string, citation: string) {
    setBusy(true)
    const reply = await request({
      ...target,
      action: 'bookmark',
      sourceId,
      citation,
      shared: share
    })
    if (reply.action === 'saved') {
      refresh((v) => v + 1)
      setPinStatus('已保存书签。')
    } else {
      setPinStatus('无法固定此版本，请重新检索。')
    }
    setBusy(false)
  }
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [groups, setGroups] = useState<Group[]>([])
  const [reading, setReading] = useState<{ citation: string; text: string; ok: boolean } | null>(
    null
  )

  const active = sources.filter((s) => selected.includes(s.id))
  const destination =
    active.length === 1 && (active[0]?.writable || active[0]?.hubWriter) ? active[0] : undefined
  function toggle(id: string) {
    setPreference('')
    setSelected((prev) => (prev.includes(id) ? prev.filter((key) => key !== id) : [...prev, id]))
    setGroups([])
    setReading(null)
  }
  async function search() {
    if (busy || !query.trim() || !active.length) {
      return
    }
    setBusy(true)
    setReading(null)
    setGroups([])
    const result = await Promise.all(
      active.map(async (source) => {
        const reply = await request({ ...scope, action: 'search', sourceId: source.id, query })
        return reply.action === 'search'
          ? { source, hits: reply.hits }
          : {
              source,
              hits: [],
              error: messages[reply.action === 'error' ? reply.reason : 'unavailable']
            }
      })
    )
    setGroups(result)
    setBusy(false)
  }
  async function read(sourceId: string, citation: string) {
    setShare(false)
    setPinStatus('')
    if (reading?.citation === citation) {
      setReading(null)
      return
    }
    setBusy(true)
    setReading(null)
    const reply = await request({ ...scope, action: 'read', sourceId, citation })
    setReading({
      citation,
      ok: reply.action === 'read',
      text:
        reply.action === 'read'
          ? reply.text
          : messages[reply.action === 'error' ? reply.reason : 'unavailable']
    })
    setBusy(false)
  }
  if (!sources.length) {
    if (bookmark) {
      return <MissingBookmarkSource />
    }
    return <p className="text-muted-foreground">暂无来源。可为当前人员和项目添加知识源。</p>
  }
  return (
    <>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="text-xs text-muted-foreground">
          选择接收本次查询的来源 · 已选 {active.length} / {sources.length}
        </legend>
        {sources.map((s) => (
          <label
            key={s.id}
            className="flex cursor-pointer items-center gap-2 rounded-md p-2 hover:bg-accent"
          >
            <Checkbox
              checked={selected.includes(s.id)}
              disabled={busy}
              onCheckedChange={() => toggle(s.id)}
            />
            <span className="min-w-0 flex-1 break-all">{s.name}</span>
            <span className="text-xs text-muted-foreground">
              {kindLabel[s.kind]} · {s.hubWriter ? '原库提交' : s.writable ? '可写回' : '只读'}
            </span>
          </label>
        ))}
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={!selected.length || busy}
            onClick={() => remember(selected)}
          >
            记为常用来源
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => remember([])}>
            清除偏好
          </Button>
        </div>
        <p role="status" className="text-xs text-muted-foreground">
          {preference || '常用来源只记住勾选项。展开自动引用可选择按任务取用的来源或停用。'}
        </p>
        <Automatic target={target} sources={sources} selected={selected} />
      </fieldset>
      <Bookmarks
        target={target}
        sources={sources}
        bookmark={bookmark}
        revision={revision}
        refresh={() => refresh((v) => v + 1)}
      />
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <Input
          disabled={busy}
          className="min-w-0"
          aria-label="知识检索"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={500}
          placeholder="输入关键词"
        />
        <Button type="submit" disabled={busy || !query.trim() || !active.length}>
          <Search />
          检索
        </Button>
      </form>
      {busy && (
        <p role="status" className="text-xs text-muted-foreground">
          正在访问来源…
        </p>
      )}
      {groups.map(({ source, hits, error }) => (
        <section key={source.id} className="space-y-2">
          <h3 className="font-medium break-all">
            {source.name} · {error ? '连接失败' : `${hits.length} 条结果`}
          </h3>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {hits.map((hit) => (
            <article key={hit.citation} className="space-y-2 border-t py-3 break-words">
              <h4 className="font-medium">{hit.title}</h4>
              <p className="select-text font-mono text-xs break-all text-muted-foreground">
                {hit.reference}
              </p>
              {hit.summary && <p>{hit.summary}</p>}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-expanded={reading?.citation === hit.citation}
                onClick={() => void read(source.id, hit.citation)}
              >
                <BookOpen />
                {reading?.citation === hit.citation ? '收起原文' : '回读引用'}
              </Button>
              {reading?.citation === hit.citation && (
                <>
                  <div className="scrollbar-sleek max-h-80 overflow-auto rounded-md bg-muted p-3 whitespace-pre-wrap select-text">
                    {reading.text}
                  </div>
                  {reading.ok && (
                    <>
                      <label className="flex items-center gap-2 text-xs">
                        <Checkbox checked={share} onCheckedChange={(v) => setShare(v === true)} />
                        允许在本{taskId ? '任务' : '项目'}的项目群和单聊中自动引用此版本
                      </label>
                      <Button
                        disabled={busy}
                        size="sm"
                        variant="outline"
                        onClick={() => void pin(source.id, hit.citation)}
                      >
                        固定到{taskId ? '任务' : '项目'}
                      </Button>
                      <span role="status" className="text-xs">
                        {pinStatus}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void copyClipboardText({
                            text: [hit.title, source.name, hit.reference, '', reading.text].join(
                              '\n'
                            ),
                            successMessage: '已复制原文和出处，可粘贴到会话。',
                            failureMessage: '复制失败'
                          })
                        }
                      >
                        复制原文和出处
                      </Button>
                    </>
                  )}
                </>
              )}
            </article>
          ))}
        </section>
      ))}
      {destination ? (
        <WriteBack
          key={destination.id}
          source={destination}
          scope={scope}
          busy={busy}
          setBusy={setBusy}
        />
      ) : (
        active.some((s) => s.writable || s.hubWriter) && (
          <p className="text-xs text-muted-foreground">单独选择一个可写来源即可写回。</p>
        )
      )}
    </>
  )
}

function ScopeView({
  personId,
  projectId,
  taskId,
  bookmark,
  reload
}: KnowledgeTarget & Arrival & { reload: () => void }) {
  const [result, setResult] = useState<KnowledgeReply>()
  useEffect(() => {
    let live = true
    void request({ personId, projectId, action: 'list' }).then((value) => {
      if (live) {
        setResult(value)
      }
    })
    return () => {
      live = false
    }
  }, [personId, projectId])
  if (!result) {
    return <p role="status">正在获取来源…</p>
  }
  if (result.action !== 'list') {
    return (
      <p role="alert" className="text-destructive">
        {messages[result.action === 'error' ? result.reason : 'unavailable']}
      </p>
    )
  }
  const scope = { personId, projectId }
  return (
    <>
      <Manager scope={scope} sources={result.sources} reload={reload} />
      {taskId && (
        <p className="text-xs text-muted-foreground">
          使用所属项目的来源。常用项、自动检索和新增书签只设置到当前话题。
        </p>
      )}
      <Browser scope={scope} taskId={taskId} sources={result.sources} bookmark={bookmark} />
    </>
  )
}

export default function KnowledgePanel({
  personId,
  projectId,
  bookmark,
  taskId
}: Partial<KnowledgeTarget> & Arrival) {
  const [revision, setRevision] = useState(0)
  const profile = useAppStoreKey('activeOrcaProfileId')
  const { groups, directory, problem } = useCompany()
  const target =
    profile && personId && projectId && !problem
      ? knowledgeRoom(groups, directory, { personId, projectId, taskId })
      : null
  const scopeKey = JSON.stringify([profile, personId, projectId, taskId, revision])
  const [arrival, clearArrival] = useState(() =>
    bookmark && bookmark.profile === profile ? { scopeKey, bookmark } : undefined
  )
  if (arrival && (!target || arrival.scopeKey !== scopeKey || arrival.bookmark !== bookmark)) {
    clearArrival(undefined)
  }
  return (
    <section
      aria-label="知识源"
      className="scrollbar-sleek h-full min-h-0 overflow-auto bg-background text-sm text-foreground"
    >
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <header className="flex items-center gap-2">
          <Database className="size-4" />
          <h2 className="flex-1 font-semibold">知识源</h2>
          {personId && projectId && (
            <Button size="sm" variant="ghost" onClick={() => setRevision((v) => v + 1)}>
              <RefreshCw />
              刷新来源
            </Button>
          )}
        </header>
        {profile && personId && (
          <PersonalMemory key={JSON.stringify([profile, personId])} personId={personId} />
        )}
        {target ? (
          <ScopeView
            reload={() => setRevision((v) => v + 1)}
            key={scopeKey}
            bookmark={arrival?.bookmark}
            {...target}
          />
        ) : (
          <p className="text-muted-foreground">
            {personId && projectId
              ? '请核对组织目录，并选择当前项目或话题的在组成员。'
              : '选择人员和项目后，可查看获准使用的知识源。'}
          </p>
        )}
      </div>
    </section>
  )
}
