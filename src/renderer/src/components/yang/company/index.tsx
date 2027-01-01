import { useState } from 'react'
import { Folders, RefreshCw, UsersRound, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { refreshBotHost } from '@/lib/bot-catalog'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { useCompany } from './roster'
import { People } from './people'
import { Projects } from './projects'
import { Maintenance } from './maintenance'
import { Problem, hint, row } from './elements'

export type CompanyEntry = {
  tab: 'people' | 'projects' | 'maintenance'
  workOrderId?: string
  workOrderRevision?: number
  personId?: string
  groupId?: string
  projectId?: string
  departmentId?: string
  subject?: string
  repairSite?: {
    roomId: string
    roomKey: string
    instanceId: string
    kindId: string
    version: string
  }
  description?: string
  suggestion?: string
}

export type CompanyPanelProps = {
  entry?: CompanyEntry
  onPerson: (id: string) => void
  onProject: (id: string) => void
  onProjectRoom: (id: string) => void
}

export default function CompanyPanel({
  onPerson,
  onProject,
  onProjectRoom,
  entry
}: CompanyPanelProps) {
  const company = useCompany()
  const [tab, setTab] = useState<CompanyEntry['tab']>(entry?.tab ?? 'people')
  const [selected, setSelected] = useState<string | null>(entry?.groupId ?? null)
  const [person, setPerson] = useState(entry?.tab === 'people' ? entry.personId : undefined)
  const [source, setSource] = useState(entry)
  function report(context: Omit<CompanyEntry, 'tab'>) {
    setSource({ tab: 'maintenance', ...context })
    setTab('maintenance')
  }
  function showPerson(id?: string) {
    setPerson(id)
    setTab('people')
  }
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  function inspect(id: string | null) {
    setSelected(id)
    setTab('projects')
  }
  async function refresh() {
    setRefreshing(true)
    setError(null)
    try {
      await Promise.all([
        refreshBotHost(LOCAL_EXECUTION_HOST_ID),
        refreshBotHostGroups(LOCAL_EXECUTION_HOST_ID)
      ])
    } catch {
      setError('本机目录未能刷新，请检查 Orca 连接。')
    }
    setRefreshing(false)
  }
  return (
    <section
      aria-label="组织与项目"
      className="@container scrollbar-sleek min-h-0 min-w-0 flex-1 overflow-y-auto bg-background text-sm text-foreground [overflow-wrap:anywhere]"
    >
      <div className="mx-auto w-full max-w-3xl space-y-4 px-3 pb-8 @lg:px-6">
        <header className={`${row} sticky top-0 z-10 border-b bg-background py-3`}>
          <Button
            size="sm"
            variant={tab === 'people' ? 'default' : 'ghost'}
            aria-pressed={tab === 'people'}
            onClick={() => showPerson()}
          >
            <UsersRound /> 同事与部门
          </Button>
          <Button
            size="sm"
            variant={tab === 'projects' ? 'default' : 'ghost'}
            aria-pressed={tab === 'projects'}
            onClick={() => inspect(null)}
          >
            <Folders /> 项目协作
          </Button>
          <Button
            size="sm"
            variant={tab === 'maintenance' ? 'default' : 'ghost'}
            aria-pressed={tab === 'maintenance'}
            onClick={() => setTab('maintenance')}
          >
            <Wrench /> 工务
          </Button>
          <div className="flex-1" />
          <Button
            size="xs"
            variant="ghost"
            aria-label="刷新本机目录"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw className={refreshing ? 'motion-safe:animate-spin' : ''} />
          </Button>
        </header>
        {company.state !== 'ready' && (
          <p role="status" className={hint}>
            {company.state === 'loading'
              ? '正在读取本机名册…'
              : '原生目录暂不可用，已列出的状态需重新核实。'}
          </p>
        )}
        <Problem message={company.problem ?? error} />
        {tab === 'people' ? (
          <People
            key={person ?? 'list'}
            company={company}
            onPerson={onPerson}
            inspect={inspect}
            personId={person}
            departmentId={entry?.departmentId}
            report={report}
          />
        ) : tab === 'maintenance' ? (
          <Maintenance
            company={company}
            onProject={onProject}
            inspect={inspect}
            source={source}
            hire={() => showPerson()}
          />
        ) : (
          <Projects
            company={company}
            selected={selected}
            initialProjectId={entry?.projectId}
            inspect={inspect}
            onProject={onProject}
            onProjectRoom={onProjectRoom}
            hire={() => showPerson()}
            showPerson={showPerson}
            report={report}
          />
        )}
      </div>
    </section>
  )
}
