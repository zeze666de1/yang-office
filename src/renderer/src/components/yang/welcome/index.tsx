import { useState } from 'react'
import { Building2, Flag, RefreshCw, UsersRound, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { botAgentLabel } from '@/components/bots/bot-presentation'
import { BotAgentLaunchPicker } from '@/components/bots/BotAgentLaunchPicker'
import { useNewBotAgentMenu, type BotAgentMenu } from '@/components/bots/use-bot-agent-choices'
import { useBotAgentSetup } from '@/components/bots/use-bot-agent-setup'
import { LOCAL_EXECUTION_HOST_ID as local } from '../../../../../shared/execution-host/execution-host'
import { engineInventory } from '../../../../../shared/yang-engines'
import { useCompany, type Company } from '../company/roster'
import { DepartmentEditor } from '../company/departments'
import { Field, Problem, explain, hint, row } from '../company/elements'
import type { Navigate } from '../building/places'
import { useBuilding } from '../building/preferences'
import {
  checkSeats,
  houseRules,
  initialPicks,
  officeOptions,
  previewSingle,
  previewTeam,
  type Picks,
  type Single
} from './plan'
import {
  clearReceipt,
  interruptedOpening,
  keepOpeningDraft,
  refreshRegister,
  startOpening,
  useOpening
} from './native'
import { Team } from './Team'
import { Room, Hire } from './Seats'
import { Receipt } from './Receipt'

export type WelcomePanelProps = { go: Navigate; onClose?: () => void }
type Props = WelcomePanelProps & { company: Company; menu: BotAgentMenu }

const modes = [
  ['team', '请班底', UsersRound],
  ['single', '单独招人', UserPlus],
  ['departments', '建部门', Building2]
] as const
const blank: Single = { name: '', purpose: '', departmentId: '' }

export default function WelcomePanel(props: WelcomePanelProps) {
  const company = useCompany()
  const menu = useNewBotAgentMenu(local, true)
  return <WelcomeForm {...props} company={company} menu={menu} />
}

export function WelcomeForm({ company, menu, go, onClose }: Props) {
  const building = useBuilding()
  const [retry] = useState(interruptedOpening)
  const [name, setName] = useState(retry?.name ?? building.name)
  const [entry, setEntry] = useState<'team' | 'single'>(retry?.mode ?? 'team')
  const [departments, editDepartments] = useState(false)
  const mode = departments ? 'departments' : entry
  const [picks, setPicks] = useState<Picks>(retry?.picks ?? initialPicks)
  const [single, setSingle] = useState(retry?.single ?? blank)
  const [withRoom, setWithRoom] = useState(retry?.withRoom ?? true)
  const [roomId, setRoomId] = useState<string>(retry?.roomId ?? '-')
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const progress = useOpening()
  const { active, done } = progress
  const ready = engineInventory(menu.model).flatMap(({ agent, state }) =>
    state === 'ready' && menu.choices.includes(agent) ? [agent] : []
  )
  // As in NewBotDialog, an install-first agent can own a local card before it can work.
  const localHire = mode === 'single' && !ready.length && menu.model.state === 'settled'
  const choices = localHire ? menu.choices : ready
  const { setup, setSetup } = useBotAgentSetup({ ...menu, choices }, local, retry?.setup)
  const team = previewTeam(company, picks, setup)
  const hire = previewSingle(company, single, setup)
  const cardAgent =
    localHire && !hire.existing && choices.includes(setup.agent) ? setup.agent : undefined
  const seats = mode === 'team' ? team.filter((s) => !picks[s.role]?.skip) : [hire]
  const hires = seats.filter((s) => !s.existing).length
  const rooms = officeOptions(company.groups, company.directory)
  const room = rooms.length === 1 ? rooms[0] : rooms.find((g) => g.id === roomId)
  const gather = mode === 'team' && withRoom
  const archived =
    room && company.directory.projects.some((p) => p.groupId === room.id && p.archivedAt)
  const issue =
    company.problem ||
    (company.state !== 'ready'
      ? company.state === 'loading'
        ? '正在读名册…'
        : '请刷新本机名册。'
      : !name.trim()
        ? '填个集团名吧。'
        : gather && !company.groupsLoaded
          ? '还没读到群列表，请刷新或取消建群。'
          : gather && rooms.length > 1 && !room
            ? '请选择一个总办群。'
            : gather && archived
              ? '这个群已归档，请先核对或取消勾选总办群。'
              : checkSeats(seats, ready, cardAgent))
  const editing = !active && !done
  async function refresh() {
    setLoading(true)
    setProblem(null)
    try {
      await refreshRegister()
    } catch (err) {
      setProblem(explain(err))
    }
    setLoading(false)
  }
  const form = { name, mode: entry, picks, single, setup, withRoom, roomId }
  function configure() {
    if (mode === 'single') {
      keepOpeningDraft(form)
    }
    go('engines')
  }
  function begin() {
    if (issue || !editing || loading || mode === 'departments') {
      return
    }
    setProblem(null)
    void startOpening(
      { name, ready, seats, cardAgent, room: gather ? (room?.id ?? null) : false },
      form
    )
  }

  return (
    <section
      aria-label="开张"
      className="yo-paper @container flex min-h-0 min-w-0 flex-1 flex-col text-sm"
    >
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-3 p-3">
          <header className="flex items-center gap-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Flag className="size-5" />
            </span>
            <h2 className="mr-auto text-base font-bold">
              {done ? '开张回执' : active ? '正在办入职' : '今天谁来上班？'}
            </h2>
            {editing && (
              <Button variant="ghost" size="sm" disabled={loading} onClick={() => void refresh()}>
                <RefreshCw /> {loading ? '刷新中' : '刷新'}
              </Button>
            )}
            {done && onClose && (
              <Button variant="ghost" size="icon-sm" aria-label="关闭开张页" onClick={onClose}>
                <X />
              </Button>
            )}
          </header>
          <Problem message={problem} />
          {(done || active || progress.problem) && (
            <Receipt
              progress={progress}
              go={go}
              again={() => {
                setSingle(blank)
                clearReceipt()
              }}
            />
          )}
          {editing && (
            <>
              <div className={row}>
                {modes.map(([key, label, Icon]) => (
                  <Button
                    key={key}
                    variant={mode === key ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={mode === key}
                    onClick={() => {
                      editDepartments(key === 'departments')
                      if (key !== 'departments') {
                        setEntry(key)
                      }
                    }}
                  >
                    <Icon /> {label}
                  </Button>
                ))}
              </div>
              {mode === 'departments' ? (
                <DepartmentEditor company={company} close={() => editDepartments(false)} />
              ) : (
                <>
                  <div className="grid items-start gap-3 @lg:grid-cols-2">
                    <Field label="集团名">
                      <Input
                        value={name}
                        maxLength={32}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </Field>
                    {hires > 0 && (
                      <div className="grid min-w-0 gap-1.5 text-xs font-medium">
                        <span>新员工引擎</span>
                        {ready.length > 0 ? (
                          <BotAgentLaunchPicker
                            model={menu.model}
                            hostId={local}
                            choices={ready}
                            value={setup}
                            withPermission={false}
                            showChatDefaultHint={false}
                            onChange={setSetup}
                          />
                        ) : (
                          <Button size="sm" variant="outline" onClick={configure}>
                            {menu.model.state === 'loading' ? '正在查找引擎…' : '去设置本机引擎'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {mode === 'team' ? (
                    <>
                      <Team
                        company={company}
                        team={team}
                        picks={picks}
                        onPicks={setPicks}
                        ready={ready}
                      />
                      <Room
                        checked={withRoom}
                        options={rooms}
                        pick={setRoomId}
                        room={room}
                        lead={seats[0]}
                        toggle={setWithRoom}
                        loaded={company.groupsLoaded}
                      />
                    </>
                  ) : (
                    <Hire company={company} single={single} seat={hire} change={setSingle} />
                  )}
                  <details className={hint}>
                    <summary className="cursor-pointer">新员工守则 · 写入个人职责</summary>
                    <p className="mt-1">{houseRules}</p>
                  </details>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {editing && mode !== 'departments' && (
        <footer className="shrink-0 border-t bg-card">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-3 py-2">
            <div className="mr-auto min-w-0 flex-1">
              <p role="status" className="text-xs font-semibold">
                {issue ??
                  `新聘 ${hires} 人 · 沿用 ${seats.length - hires} 人${gather ? (room ? ' · 沿用原群' : ' · 建总办群') : ''}`}
              </p>
              <p className={hint}>
                {cardAgent
                  ? `先办工牌，不发消息。开工前请配置 ${botAgentLabel(cardAgent)}，也可以换引擎。`
                  : '保留工牌，不发消息或建自动化。'}
              </p>
            </div>
            <Button disabled={!!issue || loading} onClick={begin}>
              <Flag /> {cardAgent ? '先建本地工牌' : progress.problem ? '继续开张' : '开张'}
            </Button>
          </div>
        </footer>
      )}
    </section>
  )
}
