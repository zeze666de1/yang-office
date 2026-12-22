import { useState } from 'react'
import { ChevronRight, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useBotHostProjects } from '@/components/bots/BotProjectPicker'
import { Input } from '@/components/ui/input'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { LazyBotGroupMembersDialog } from '@/components/bots/lazy-bot-dialogs'
import {
  normalized,
  projectOf,
  type ProjectLink
} from '../../../../../shared/yang-company/directory'
import { localProjectLink } from '../chat/room-sources'
import { previewLine } from '../chat/preview-line'
import { ProjectPage, type ProjectProps } from './project-page'
import { Choice, hint, row } from './elements'
export function Projects(
  props: Omit<ProjectProps, 'catalog' | 'initialLink' | 'setups'> & {
    initialProjectId?: string
    selected: string | null
    hire: () => void
  }
) {
  const { company, selected, inspect, hire } = props
  const [creating, setCreating] = useState(false)
  const [archive, setArchive] = useState(false)
  const [query, setQuery] = useState('')
  const catalog = useBotHostProjects('local')
  const setups = useAppStoreKey('projectHostSetups')
  const [filter, setFilter] = useState<ProjectLink>(() => ({ projectId: props.initialProjectId }))
  const active = localProjectLink(filter, setups)?.binding
  const scope = active?.projectId ?? filter.projectId ?? '*'
  const room = company.groups.find(
    (g) => g.id === selected || g.threads?.some((t) => t.id === selected)
  )
  const projects = company.groups.map((group) => {
    const meta = projectOf(company.directory, group)
    const link = localProjectLink(meta, setups)?.binding
    const id = link?.projectId ?? (meta.projectSource ? undefined : meta.projectId)
    return { group, meta, native: catalog.find((p) => p.id === id) }
  })
  const closed = projects.filter((p) => p.meta.archivedAt).length
  const listed = projects.filter(
    ({ group, meta, native }) =>
      Boolean(meta.archivedAt) === archive &&
      (scope === '*' ||
        (scope === '-'
          ? !company.directory.projects.some((p) => p.groupId === group.id)
          : native?.id === scope)) &&
      normalized(
        [
          group.name,
          meta.title,
          native?.displayName,
          meta.brief,
          meta.handover,
          ...group.members.map((m) => company.people.find((p) => p.id === m.botId)?.name)
        ].join(' ')
      ).includes(normalized(query))
  )
  if (room) {
    return (
      <ProjectPage
        key={room.id}
        {...props}
        catalog={catalog}
        setups={setups}
        room={room}
        initialRoomId={selected ?? room.id}
        initialLink={catalog.some((p) => p.id === scope) ? (active ?? filter) : undefined}
      />
    )
  }
  return (
    <>
      <div className={row}>
        <Button
          size="sm"
          variant={archive ? 'ghost' : 'secondary'}
          aria-pressed={!archive}
          onClick={() => setArchive(false)}
        >
          项目群 · {company.groups.length - closed}
        </Button>
        <Button
          size="sm"
          variant={archive ? 'secondary' : 'ghost'}
          aria-pressed={archive}
          onClick={() => setArchive(true)}
        >
          归档 · {closed}
        </Button>
        <div className="flex-1" />
        <Button
          size="sm"
          disabled={company.state !== 'ready'}
          onClick={() => (company.bots.length >= 2 ? setCreating(true) : hire())}
        >
          <Users />
          {company.bots.length >= 2 ? '组建项目群' : '先请同事入职'}
        </Button>
      </div>
      {selected && <p className={hint}>当前目录未读到所选项目，未切到其他群。</p>}
      <div className="grid gap-3 @lg:grid-cols-2 @lg:items-end">
        <Choice
          label="按原生项目筛选"
          value={scope}
          onChange={(projectId) =>
            setFilter(localProjectLink({ projectId }, setups)?.binding ?? { projectId })
          }
          options={[
            ['*', '全部项目与群'],
            ['-', '尚未立项的群'],
            ...catalog.map((project): [string, string] => [project.id, project.displayName])
          ]}
        />
        <Input
          value={query}
          aria-label="查找项目"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="查项目、成员或交接资料"
        />
      </div>
      {scope !== '*' && scope !== '-' && (
        <p className={hint}>可组建新群，或在全部群中选择一个已有群关联该项目。</p>
      )}
      {listed.map(({ group, meta, native }) => {
        const names = group.members.map(
          (m) => company.people.find((p) => p.id === m.botId)?.name ?? '待核对'
        )
        const lead = company.people.find((p) => p.id === meta.leadId)
        return (
          <button
            className="group flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left text-card-foreground hover:bg-accent"
            key={group.id}
            onClick={() => inspect(group.id)}
          >
            <span className="grid min-w-0 flex-1 gap-1">
              <span className="truncate font-semibold">{meta.title || group.name}</span>
              <span className={hint}>
                {meta.projectId
                  ? (native?.displayName ?? '原项目未连接')
                  : company.directory.projects.some((p) => p.groupId === group.id)
                    ? '本机登记'
                    : '未立项'}
                {meta.title && meta.title !== group.name && ` · 原群 ${group.name}`}
                {meta.kind === 'general'
                  ? ' · 综合群'
                  : meta.kind === 'maintenance'
                    ? ' · 工务群'
                    : ''}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {lead && `主责 ${lead.name} · `}
                {names.join('、')}
                {group.remoteMembers?.length ? ' 等' : ''}
              </span>
              {(meta.handover || meta.brief || group.latest?.text) && (
                <span className="line-clamp-2 text-xs leading-relaxed">
                  {archive ? meta.handover : meta.brief || previewLine(group.latest?.text ?? '')}
                </span>
              )}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )
      })}
      {!listed.length && (
        <p className={hint}>
          {!company.groupsLoaded
            ? '原生群目录尚未读回。'
            : archive
              ? '没有匹配的归档项目。'
              : query
                ? '未找到匹配的项目。'
                : '选两位以上同事组建原生群。每个群独立保留成员会话、事项和交付记录。'}
        </p>
      )}
      {creating && (
        <LazyBotGroupMembersDialog
          availableBots={company.bots}
          onCreated={(g) => {
            setArchive(false)
            inspect(g.id)
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  )
}
