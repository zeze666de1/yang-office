import { badgeName } from './badges'
import { DepartmentEditor } from './departments'
import { useState } from 'react'
import { ArrowLeft, Building2, Contact, MessageCircle, UserPlus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { openInOffice } from '../building/route'
import { GameArt } from '../illustration'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { BotFaceContext } from '@/components/bots/bot-face-context'
import { useIdentityFaces } from './identity-faces'
import { OfficeHire } from './office-hire'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import {
  isReleased,
  projectOf,
  examples,
  normalized,
  saveCard
} from '../../../../../shared/yang-company/directory'
import { commitDirectory, currentDirectory } from './directory-store'
import { registerTemporary, temporaryPurpose } from './temporary-invite'
import { Choice, Field, Problem, box, explain, heading, hint, row } from './elements'
import type { Company, Person } from './roster'

import { beforeAliasChange } from './office-address'
import type { CompanyEntry } from './index'
type Hire = { name: string; purpose: string; temporary?: boolean; departmentId?: string }
type Route = {
  company: Company
  personId?: string
  departmentId?: string
  report: (context: Omit<CompanyEntry, 'tab'>) => void
  onPerson: (id: string) => void
  inspect: (id: string | null) => void
}

function CardEditor({
  person,
  company,
  onPerson,
  inspect,
  close,
  report
}: Route & { person: Person; close: () => void }) {
  const [original] = useState(company.directory)
  const [initial] = useState(person.profile)
  const [card, setCard] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const bot = company.bots.find((b) => b.id === person.id)
  const projects = company.groups.filter((g) => g.members.some((m) => m.botId === person.id))
  function save() {
    try {
      const directory =
        initial.alias === card.alias.trim()
          ? original
          : beforeAliasChange(original, company.groups, company.bots, card.botId)
      commitDirectory(original, saveCard(directory, company.bots, card))
      close()
    } catch (err) {
      setError(explain(err))
    }
  }
  return (
    <section className={box}>
      <div className={row}>
        <Button size="sm" variant="ghost" onClick={close}>
          <ArrowLeft /> 名册
        </Button>
        {bot && <BotAvatar bot={bot} />}
        <h3 className={heading}>{badgeName(person)}</h3>
        <Button size="sm" variant="outline" onClick={() => onPerson(person.id)}>
          <MessageCircle /> 私聊
        </Button>
        <Button variant="ghost" size="sm" onClick={() => report({ personId: person.id })}>
          报修
        </Button>
      </div>
      <div className="grid gap-3 @md:grid-cols-2">
        <Field label="工牌名">
          <Input
            maxLength={48}
            value={card.alias}
            placeholder={bot?.name}
            onChange={(e) => setCard({ ...card, alias: e.target.value })}
          />
        </Field>
        <Choice
          label="所属部门"
          value={card.departmentId ?? '-'}
          options={[
            ['-', '待分配'],
            ...company.directory.departments.map((d): [string, string] => [d.id, d.name])
          ]}
          onChange={(v) => setCard({ ...card, departmentId: v === '-' ? null : v })}
        />
        <Choice
          label="岗位"
          value={card.position}
          options={[
            ['director', '负责人'],
            ['member', '员工']
          ]}
          onChange={(v) => setCard({ ...card, position: v === 'director' ? 'director' : 'member' })}
        />
        <Choice
          label="聘用方式"
          value={card.employment}
          options={[
            ['regular', '正式员工'],
            ['temporary', '项目临时员工']
          ]}
          onChange={(v) =>
            setCard({ ...card, employment: v === 'regular' ? 'regular' : 'temporary' })
          }
        />
      </div>
      <p className={hint}>
        项目交办可用工牌名，原生群点名仍用「{bot?.name}
        」。调岗、转正或退回临时岗都保留原身份、会话与工作记录，不改变权限。
      </p>
      {card.employment === 'temporary' && (
        <p className={hint}>
          每个群与话题各用独立会话，私聊走个人会话。结项或交接后可收回临时工位，离群请用原群成员管理。
        </p>
      )}
      {card.alias &&
        company.people.some(
          (p) => p.id !== person.id && normalized(p.name) === normalized(card.alias)
        ) && <p className={hint}>有同名工牌，私聊仍按原身份打开。群里请点原名。</p>}
      <Problem message={error} />
      <Button size="sm" onClick={save} disabled={Boolean(company.problem)}>
        {person.profile.employment === 'temporary' && card.employment === 'regular'
          ? '确认转正'
          : person.profile.employment === 'regular' && card.employment === 'temporary'
            ? '确认退回临时岗'
            : '保存工牌'}
      </Button>
      {card === initial && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => openInOffice({ desk: 'growth', personId: person.id, subject: 'closet' })}
        >
          <GameArt name="wand" size={22} />
          去造型室
        </Button>
      )}
      <div className="space-y-2 border-t pt-3">
        <h4 className={heading}>参与的项目群</h4>
        {projects.map((g) => (
          <Button
            key={g.id}
            variant="outline"
            size="sm"
            className="max-w-full"
            onClick={() => inspect(g.id)}
          >
            <span className="truncate">{projectOf(company.directory, g).title || g.name}</span>
            {isReleased(projectOf(company.directory, g), g, person.id) ? ' · 已交接' : ''}
            {company.directory.projects.some((p) => p.groupId === g.id && p.archivedAt)
              ? ' · 已归档'
              : ''}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => inspect(null)}>
          去项目群安排工位
        </Button>
        {!projects.length && (
          <p className={hint}>
            {company.groupsLoaded ? '暂无本机项目群记录。' : '项目群尚未读回。'}
          </p>
        )}
      </div>
    </section>
  )
}

export function People(props: Route) {
  const faces = useIdentityFaces(props.company.directory, props.company.bots)
  return (
    <BotFaceContext.Provider value={faces}>
      <Roster {...props} />
    </BotFaceContext.Provider>
  )
}

function Roster(props: Route) {
  const { company, onPerson } = props
  const [mode, setMode] = useState<'list' | 'hire' | 'departments'>('list')
  const [editing, setEditing] = useState<string | null>(props.personId ?? null)
  const [hireError, setHireError] = useState<string | null>(null)
  const [hire, setHire] = useState<Hire | null>(null)
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState(props.departmentId ?? '*')
  const close = () => {
    setMode('list')
    setEditing(null)
  }
  const { bots, people, directory } = company
  const person = people.find((p) => p.id === editing)
  const filter = directory.departments.some((d) => d.id === dept) || dept === '-' ? dept : '*'
  const visible = people.filter(
    (p, i) =>
      (filter === '*' || (p.profile.departmentId ?? '-') === filter) &&
      normalized([badgeName(p), p.department, bots[i].name].join(' ')).includes(normalized(query))
  )
  if (person) {
    return (
      <>
        <Problem message={hireError} />
        <CardEditor key={person.id} person={person} close={close} {...props} />
      </>
    )
  }
  if (mode === 'departments') {
    return <DepartmentEditor company={company} close={close} />
  }
  const creating = mode === 'hire' || !bots.length
  return (
    <>
      <div className={row}>
        {!!bots.length && creating && (
          <Button size="sm" variant="ghost" onClick={close}>
            <ArrowLeft /> 名册
          </Button>
        )}
        <h3 className={heading}>{creating ? '请同事入职' : `${people.length} 位同事`}</h3>
        <div className="flex-1" />
        <Button
          size="sm"
          variant="outline"
          disabled={company.state !== 'ready' || !!company.problem}
          onClick={() =>
            setHire({
              name: '',
              purpose: temporaryPurpose,
              temporary: true
            })
          }
        >
          临时小精灵
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setMode('departments')}
          disabled={!!company.problem}
        >
          <Building2 /> 部门
        </Button>
        <Button
          size="sm"
          onClick={() => (creating ? setHire({ name: '', purpose: '' }) : setMode('hire'))}
          disabled={company.state !== 'ready'}
        >
          <UserPlus />
          {creating ? '自定义岗位' : '入职'}
        </Button>
      </div>
      <Problem message={hireError} />
      {editing && !person && <p className={hint}>名册暂未读到这位同事，请刷新。</p>}
      {creating ? (
        <>
          <p className={hint}>
            选一位新同事，改名字、职责和工作习惯，再选用哪个引擎。入职后还能在工牌上改。
          </p>
          <div className="grid gap-2 @lg:grid-cols-2">
            {examples.map(([id, department, name, purpose]) => {
              const exists = bots.some((b) => b.name === name)
              return (
                <button
                  key={id}
                  type="button"
                  className="flex items-start gap-3 rounded-xl border p-3 text-left hover:bg-accent disabled:opacity-60"
                  disabled={company.state !== 'ready' || exists}
                  onClick={() => setHire({ name, purpose, departmentId: id })}
                >
                  <Contact className="mt-0.5 size-4 shrink-0" />
                  <span className="grid gap-1">
                    <strong className={heading}>
                      {name}
                      {exists ? ' · 已入职' : ''}
                    </strong>
                    <span className={hint}>
                      {directory.departments.find((d) => d.id === id)?.name ?? department} ·{' '}
                      {purpose}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <Input
            aria-label="查找同事"
            placeholder="搜工牌名、原名或部门"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className={row}>
            {[{ id: '*', name: '全部' }, ...directory.departments, { id: '-', name: '待分配' }].map(
              (d) => (
                <Button
                  key={d.id}
                  size="xs"
                  className="max-w-full"
                  variant={d.id === filter ? 'secondary' : 'ghost'}
                  aria-pressed={d.id === filter}
                  onClick={() => setDept(d.id)}
                >
                  <span className="truncate">{d.name}</span>
                </Button>
              )
            )}
          </div>
          <div className="divide-y rounded-xl border px-3">
            {visible.map((p) => {
              const bot = bots.find((b) => b.id === p.id)!
              return (
                <div key={p.id} className="flex min-w-0 items-center gap-2 py-2">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 text-left hover:bg-accent"
                    onClick={() => setEditing(p.id)}
                  >
                    <BotAvatar bot={bot} className="size-8 shrink-0" />
                    <span className="grid min-w-0 gap-0.5">
                      <strong className="truncate font-medium">
                        {badgeName(p)}
                        {bot.paused ? ' · 已暂停' : ''}
                      </strong>
                      <span className={hint}>
                        {p.department} · {p.profile.position === 'director' ? '负责人' : '员工'} ·{' '}
                        {p.profile.employment === 'regular'
                          ? '正式'
                          : p.seated
                            ? '临时'
                            : '临时 · 候场'}
                      </span>
                      {p.profile.alias && <span className={hint}>@{bot.name}</span>}
                    </span>
                  </button>
                  <Button variant="ghost" size="xs" onClick={() => setEditing(p.id)}>
                    工牌
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => onPerson(p.id)}>
                    私聊
                  </Button>
                </div>
              )
            })}
            {!visible.length && (
              <p className="py-4 text-sm text-muted-foreground">没有符合条件的同事。</p>
            )}
          </div>
        </>
      )}
      {hire && (
        <OfficeHire
          temporary={hire.temporary}
          hosts={[LOCAL_EXECUTION_HOST_ID]}
          initialName={hire.name}
          initialPurpose={hire.purpose}
          onOpenChange={(open, made) => {
            if (!open) {
              setHire(null)
              if (made && made.hostId === LOCAL_EXECUTION_HOST_ID) {
                setHireError(null)
                try {
                  if (hire.temporary) {
                    registerTemporary(made, dept)
                  } else if (hire.departmentId) {
                    const before = currentDirectory()
                    if (!before.cards.some((c) => c.botId === made.id)) {
                      const next = saveCard(before, [made], {
                        botId: made.id,
                        alias: '',
                        departmentId: hire.departmentId,
                        position: 'director',
                        employment: 'regular'
                      })
                      commitDirectory(before, next)
                    }
                  }
                } catch (err) {
                  const problem = hire.temporary
                    ? '临时工牌未能保存。请在工牌中补选聘用方式。'
                    : '岗位未能登记。请在工牌中核对部门和岗位。'
                  setHireError(`员工已创建，${problem}${explain(err)}`)
                }
                setMode('list')
                setEditing(made.id)
              }
            }
          }}
        />
      )}
    </>
  )
}
