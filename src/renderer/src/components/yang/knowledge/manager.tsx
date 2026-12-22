import { VaultFields, blankVault } from './VaultFields'
import { useState } from 'react'
import { FolderOpen, Plus, Unplug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Picker } from './Picker'
import type {
  Choice,
  KnowledgeCatalog,
  KnowledgeScope,
  KnowledgeSource,
  ManageRequest,
  ToolChoice
} from '../../../../../shared/yang-knowledge'
import { request } from './request'

const kinds = [
  { id: 'mcp', name: '已有 MCP 服务器' },
  { id: 'federated', name: '已有联邦索引' },
  { id: 'employee', name: '已授权员工服务' }
]
const labels = (items: string[]) => items.map((id) => ({ id, name: id }))
function supports(tool: ToolChoice, input: string, write = false) {
  return (
    (!tool.inputs.length || tool.inputs.includes(input)) &&
    (write ? tool.readOnly !== true : tool.readOnly !== false)
  )
}

export function Manager({
  scope,
  sources,
  reload
}: {
  scope: KnowledgeScope
  sources: KnowledgeSource[]
  reload: () => void
}) {
  const [catalog, setCatalog] = useState<KnowledgeCatalog>()
  const [kind, setKind] = useState('mcp')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [remove, setRemove] = useState('')
  const [tools, setTools] = useState<ToolChoice[]>([])
  const [server, setServer] = useState('')
  const [search, setSearch] = useState('')
  const [read, setRead] = useState('')
  const [write, setWrite] = useState('')
  const [key, setKey] = useState<'id' | 'uri'>('id')
  const [profile, setProfile] = useState('')
  const [purpose, setPurpose] = useState<'employee_training' | 'hotel_static_service_questions'>(
    'employee_training'
  )
  const [ticket, setTicket] = useState('')
  const [vaults, setVaults] = useState<Choice[]>([])
  const [vault, setVault] = useState('')
  const [options, setOptions] = useState(blankVault)
  const [projects, setProjects] = useState<string[]>([])

  async function manage(input: ManageRequest) {
    if (busy) {
      return
    }
    setError('')
    setBusy(true)
    const result = await request({ ...scope, ...input })
    setBusy(false)
    if (result.action === 'saved') {
      reload()
      return
    }
    if (result.action === 'error') {
      setError(
        result.reason === 'denied'
          ? '无法授权。请检查名称是否重复、员工授权和工具参数。'
          : '无法完成操作。请核对来源、连接和配置后重试。'
      )
    } else if (result.action === 'catalog') {
      setCatalog(result.catalog)
    } else if (result.action === 'pick') {
      setTicket(result.ticket)
      setVaults(result.vaults)
      setVault('')
      setOptions(blankVault)
      setProjects([])
      setName('')
    } else if (result.action === 'projects') {
      setProjects(result.projects)
      if (!result.projects.length) {
        setError('当前隐私范围内没有带项目标识的记录。')
      }
    } else if (result.action === 'tools') {
      setTools(result.tools)
      const find = (pattern: RegExp, field: string) =>
        result.tools.find((t) => pattern.test(t.name) && supports(t, field))
      setSearch(find(/search$/i, 'query')?.name ?? '')
      const fetch = find(/(fetch|get|read)$/i, 'id') ?? find(/(fetch|get|read)$/i, 'uri')
      setRead(fetch?.name ?? '')
      setKey(fetch?.inputs.includes('uri') ? 'uri' : 'id')
      if (!result.tools.length) {
        setError('此服务器没有可用工具。')
      }
    }
  }
  const choices = (field: string, writing = false) =>
    labels(tools.filter((t) => supports(t, field, writing)).map((t) => t.name))
  const source: Extract<ManageRequest, { action: 'attach' }>['source'] =
    kind === 'mcp'
      ? {
          kind,
          serverId: server,
          searchTool: search,
          readTool: read,
          readKey: key,
          ...(write ? { writeTool: write } : {})
        }
      : kind === 'employee'
        ? { kind, profile, purpose }
        : { kind: 'federated', ticket, vaultId: vault, ...options, project: options.project.trim() }
  const ready =
    kind === 'mcp'
      ? server && search && read
      : kind === 'employee'
        ? profile
        : vault && options.project.trim() && (options.noteIds?.length ?? 0) <= 128
  return (
    <section className="space-y-3">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => {
          if (catalog) {
            setCatalog(undefined)
            setRemove('')
            setError('')
          } else {
            void manage({ action: 'catalog' })
          }
        }}
      >
        <Plus />
        {catalog ? '收起来源管理' : '添加或管理来源'}
      </Button>
      {catalog && (
        <fieldset
          disabled={busy}
          className="space-y-3 rounded-xl border bg-card p-3 text-card-foreground"
        >
          {[
            ...sources,
            ...catalog.inactive.map((s) => ({ ...s, name: `${s.name}（已失效）` }))
          ].map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all">{s.name}</span>
              {remove === s.id ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setRemove('')}>
                    取消
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => void manage({ action: 'remove', sourceId: s.id })}
                  >
                    确认移除
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setRemove(s.id)}>
                  <Unplug />
                  移除
                </Button>
              )}
            </div>
          ))}
          {sources.length > 0 && (
            <p className="text-xs text-muted-foreground">
              仅解绑当前人员和项目，不删除服务器或原始资料。原配置中的来源可恢复。
            </p>
          )}
          {catalog.disabled.map((s) => (
            <Button
              key={s.id}
              variant="outline"
              size="sm"
              onClick={() => void manage({ action: 'restore', sourceId: s.id })}
            >
              恢复 {s.name}
            </Button>
          ))}
          <Picker
            label="来源类型"
            choices={kinds}
            value={kind}
            change={(v) => {
              setKind(v)
              setName('')
              setError('')
              setWrite('')
            }}
          />
          {kind === 'mcp' && (
            <>
              {catalog.servers.length ? (
                <Picker
                  label="服务器 · 选择后读取工具清单"
                  value={server}
                  choices={catalog.servers}
                  change={(id) => {
                    setServer(id)
                    setName(catalog.servers.find((s) => s.id === id)?.name ?? '')
                    setTools([])
                    setWrite('')
                    setSearch('')
                    setRead('')
                    void manage({ action: 'tools', serverId: id })
                  }}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {catalog.mcpStatus === 'offline'
                    ? '当前未连接本机 MCP 清单。'
                    : catalog.mcpStatus === 'disabled'
                      ? '请先为这位员工开启主机 MCP 服务器权限。'
                      : '请在 MCP 设置中启用此员工的引擎与工作区。支持 HTTP 和共享进程服务器。'}
                </p>
              )}
              {tools.length > 0 && (
                <>
                  <Picker
                    label="检索工具 · query"
                    choices={choices('query')}
                    value={search}
                    change={setSearch}
                  />
                  <Picker
                    label="回读参数"
                    choices={labels(['id', 'uri'])}
                    value={key}
                    change={(v) => {
                      setKey(v === 'id' ? 'id' : 'uri')
                      setRead('')
                    }}
                  />
                  <Picker label="回读工具" choices={choices(key)} value={read} change={setRead} />
                  <Picker
                    label="写回工具 · text"
                    choices={[
                      { id: '!off', name: '不允许写回' },
                      ...choices('text', true).filter((c) => c.id !== read && c.id !== search)
                    ]}
                    value={write || '!off'}
                    change={(v) => setWrite(v === '!off' ? '' : v)}
                  />
                  <p className="text-xs text-muted-foreground">
                    检索应返回 results，回读应返回原引用和 text。只选择已限制到本项目的工具。
                  </p>
                </>
              )}
            </>
          )}
          {kind === 'federated' && (
            <>
              <Button size="sm" variant="outline" onClick={() => void manage({ action: 'pick' })}>
                <FolderOpen />
                选择 federated-vaults.json
              </Button>
              {vaults.length > 0 && (
                <>
                  <Picker
                    label="资料库"
                    choices={vaults}
                    value={vault}
                    change={(id) => {
                      setVault(id)
                      setOptions(blankVault)
                      setProjects([])
                      setName(vaults.find((v) => v.id === id)?.name ?? '')
                    }}
                  />
                  {vault && (
                    <VaultFields
                      key={vault}
                      projects={projects}
                      options={options}
                      change={(v) => {
                        if (v.privacy !== options.privacy) {
                          setProjects([])
                        }
                        setOptions(v)
                      }}
                      load={() =>
                        void manage({
                          action: 'projects',
                          vaultId: vault,
                          ticket,
                          privacy: options.privacy
                        })
                      }
                    />
                  )}{' '}
                </>
              )}
            </>
          )}
          {kind === 'employee' &&
            (catalog.employees.length ? (
              <>
                <Picker
                  label="本机员工服务"
                  value={profile}
                  choices={catalog.employees}
                  change={(v) => {
                    setProfile(v)
                    setName(v)
                  }}
                />
                <Picker
                  label="授权用途"
                  choices={[
                    { id: 'employee_training', name: '员工培训' },
                    { id: 'hotel_static_service_questions', name: '静态服务问答' }
                  ]}
                  value={purpose}
                  change={(v) =>
                    setPurpose(v === 'employee_training' ? v : 'hotel_static_service_questions')
                  }
                />
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                本机暂无配对的员工服务地址和令牌。需要管理员预先提供员工服务凭据。
              </p>
            ))}
          {ready && (
            <div className="flex gap-2">
              <Input
                placeholder="来源名称"
                aria-label="来源名称"
                value={name}
                maxLength={128}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                disabled={!name.trim() || busy}
                onClick={() => void manage({ action: 'attach', name: name.trim(), source })}
              >
                添加来源
              </Button>
            </div>
          )}
        </fieldset>
      )}
      {busy && (
        <p role="status" className="text-xs text-muted-foreground">
          正在核对来源…
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
