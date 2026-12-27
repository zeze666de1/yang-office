import { useMemo, useRef, useState } from 'react'
import { useNativeChatPickerFocusReturn } from '@/components/native-chat/composer/focus/native-chat-picker-focus-return'
import { ListChecks, Paperclip, Target, WandSparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import type { StructuredRoomTools } from '@/components/native-chat/native-chat-view-types'
import { getNativeChatAgentProfile } from '../../../../../shared/native-chat/input/commands/native-chat-agent-profiles'
import { agentSessionThreadGoalOfferedStatusChange } from '../../../../../shared/agent-session/thread-goals/agent-session-thread-goal'
import {
  AGENT_SESSION_THREAD_GOAL_OBJECTIVE_MAX_LENGTH,
  type AgentSessionThreadGoalChange
} from '../../../../../shared/agent-session/thread-goals/agent-session-thread-goal-wire'
import { changeGoal, lastModeRun, planControl, type Session } from './session-controls'
import { ProjectContext } from './ProjectContext'

type RoomProps = {
  personId?: string
  compact?: boolean
  label: string
  agent?: StructuredRoomTools['agent']
  composerRef: StructuredRoomTools['composerRef']
  session?: Session
  direct?: StructuredRoomTools['transport']
  openDirect?: () => void
  choose?: () => void
  unavailable?: string
  attach: boolean
}

function Alternative({ openDirect, choose }: RoomProps) {
  return openDirect ? (
    <Button size="xs" variant="outline" onClick={openDirect}>
      打开该同事的原生单聊
    </Button>
  ) : choose ? (
    <Button size="xs" variant="outline" onClick={choose}>
      选择群内同事
    </Button>
  ) : null
}

const status = {
  active: '已设置',
  paused: '已暂停',
  blocked: '受阻',
  complete: '已完成',
  usageLimited: '用量受限',
  budgetLimited: '预算受限'
}

function GoalProgress({ session }: { session: Session }) {
  const goal = session.threadGoal?.goal
  if (!goal || (goal.status !== 'active' && goal.status !== 'paused')) {
    return null
  }
  // A goal can be active while the last turn is still a completed plan.
  const latest = session.latestTurn
  if (!session.readCurrent || latest === undefined) {
    return <p>当前会话的执行状态尚未确认。</p>
  }
  if (latest?.turn.state === 'running') {
    return <p>当前会话正在执行。暂停或清除目标后，已开始的回合仍可能继续。</p>
  }
  if (goal.status === 'paused') {
    return <p>当前没有执行中的回合。继续目标会保留原文。</p>
  }
  if (session.sendOut) {
    return <p>消息正在提交，请等候回执。</p>
  }
  const last = lastModeRun(session)
  return (
    <p>
      当前没有执行中的回合。
      {last?.mode === 'plan' && '上一轮是计划模式，切换模式只影响下一轮。'}
      可在本会话补充下一步，无需重发原任务。
    </p>
  )
}

function GoalTool(props: RoomProps) {
  const { session, direct, label, unavailable } = props
  const [objective, setObjective] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const changing = useRef(false)
  const control = session?.threadGoal
  const goal = control?.goal
  const title = goal ? `目标模式 · ${status[goal.status]}` : '目标模式'
  const next = goal && control && agentSessionThreadGoalOfferedStatusChange(goal.status, control)
  const blocked =
    unavailable ||
    (!control?.hostChanges || (direct && !direct.threadGoal)
      ? '当前会话未提供可写的原生目标。'
      : '')
  const pending = saving || control?.pending
  const submit = async (change: AgentSessionThreadGoalChange) => {
    if (blocked || !session || pending || changing.current) {
      return
    }
    changing.current = true
    setSaving(true)
    setMessage('')
    try {
      const result = await changeGoal(session, change, direct)
      if (result === 'accepted') {
        setMessage('已收到主机回执，目标状态以上方会话记录为准。')
        if (change.kind === 'set') {
          setObjective('')
        }
      } else {
        setMessage(
          result === 'goalsDisabled' ? '当前引擎已禁用目标。' : '未确认目标变更，请检查当前会话。'
        )
      }
    } catch {
      setMessage('未收到主机回执，请先核对目标状态。')
    }
    changing.current = false
    setSaving(false)
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs" aria-label={title} title={title}>
          {!props.compact && <Target />}
          {props.compact && goal?.status === 'active'
            ? '目标已设'
            : direct
              ? title
              : title.replace('目标模式', '目标')}
        </Button>
      </PopoverTrigger>
      <PopoverContent data-yo-palette="chat" align="start" className="w-80">
        <div className="scrollbar-sleek flex max-h-[65vh] flex-col gap-2 overflow-y-auto p-3 text-xs">
          <strong className="break-words">{label} · 目标模式</strong>
          {goal && (
            <p className="whitespace-pre-wrap break-words">
              {status[goal.status]} · {goal.objective}
            </p>
          )}
          {session && !blocked && <GoalProgress session={session} />}
          {blocked ? (
            <p>{blocked}</p>
          ) : (
            <>
              {goal && (
                <div className="flex gap-1">
                  {next && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={pending}
                      onClick={() => void submit({ kind: 'status', status: next })}
                    >
                      {next === 'active' ? '继续目标' : '暂停目标'}
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={pending}
                    onClick={() => void submit({ kind: 'clear' })}
                  >
                    清除目标
                  </Button>
                </div>
              )}
              {!goal && <p>设置后可能立即开始工作。</p>}
              {!direct && <p>仅修改这位同事在当前群话题里的目标，不会代发群消息。</p>}
              <Textarea
                aria-label="目标内容"
                placeholder="希望达成什么结果？"
                value={objective}
                maxLength={AGENT_SESSION_THREAD_GOAL_OBJECTIVE_MAX_LENGTH}
                disabled={pending}
                onChange={(e) => {
                  setMessage('')
                  setObjective(e.target.value)
                }}
              />
              <Button
                size="sm"
                disabled={pending || !objective.trim()}
                onClick={() => void submit({ kind: 'set', objective })}
              >
                {pending ? '等待主机回执…' : goal ? '替换当前目标' : '设置目标'}
              </Button>
            </>
          )}
          {message && <p role="status">{message}</p>}
          <Alternative {...props} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function PlanTool(props: RoomProps) {
  const { label, session, unavailable } = props
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const mode = planControl(session)
  const run = useMemo(() => lastModeRun(session), [session])
  const blocked =
    unavailable ||
    (!mode ? '当前会话没有提供计划模式。' : !mode.available ? '当前暂不能切换，请等会话就绪。' : '')
  const change = async () => {
    if (!mode || blocked || busy.current) {
      return
    }
    busy.current = true
    setPending(true)
    try {
      const accepted = await mode.change()
      if (!accepted) {
        toast.error(`${label} · 未确认模式切换，请先核对会话。`)
      }
    } catch {
      toast.error(`${label} · 模式切换未收到回执。`)
    }
    busy.current = false
    setPending(false)
  }
  const next = pending ? '保存中' : mode?.plan ? (mode.selected ? '下一轮' : '已选择') : ''
  const text = next ? `计划模式 · ${next}` : '计划模式'
  const compact = pending ? '计划保存中' : mode?.plan && mode.selected ? '下轮计划' : '计划'
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="xs"
          aria-label={text}
          title={text}
          aria-pressed={Boolean(mode?.plan)}
          aria-busy={pending}
        >
          {!props.compact && <ListChecks />}
          {props.compact ? compact : props.direct ? text : text.replace('计划模式', '计划')}
        </Button>
      </PopoverTrigger>
      <PopoverContent data-yo-palette="chat" align="start">
        <div className="grid gap-2 p-3 text-xs">
          <strong>{label} · 计划模式</strong>
          {mode && (
            <div role="status" className="grid gap-1">
              <span>
                {pending
                  ? '正在保存选择…'
                  : mode.plan
                    ? mode.selected
                      ? '下个新回合将使用计划模式。'
                      : '已选计划模式，尚未读到下轮设置。'
                    : '当前选择为默认模式。'}
              </span>
              <span>
                {run
                  ? `${run.running ? '本轮正在使用' : '最近一轮使用了'}${run.mode === 'plan' ? '计划' : '默认'}模式。`
                  : '尚无可核对的回合模式记录。'}
              </span>
            </div>
          )}
          <p>{blocked || '只切换这个会话的下一轮模式。运行中的同轮引导会保留原模式。'}</p>
          {!blocked && (
            <Button size="sm" disabled={pending} onClick={() => void change()}>
              {pending ? '正在确认…' : mode?.plan ? '恢复默认模式' : '下一轮使用计划模式'}
            </Button>
          )}
          <Alternative {...props} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function Skills(props: RoomProps) {
  const { composerRef, agent, direct, unavailable } = props
  const prefix = agent && getNativeChatAgentProfile(agent)?.skillPrefix
  const [open, setOpen] = useState(false)
  const insert = () => {
    if (!prefix || !composerRef.current?.openSkillPicker?.(prefix)) {
      toast.error('输入框暂不可用，请先完成当前对话卡片。')
    }
  }
  const { triggerRef, notePick, onInteractOutside, onCloseAutoFocus } =
    useNativeChatPickerFocusReturn(insert)
  if (direct && prefix && !unavailable) {
    return (
      <Button variant="outline" size="xs" onClick={insert}>
        <WandSparkles />
        插入技能
      </Button>
    )
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button ref={triggerRef} variant="outline" size="xs" aria-label="插入技能">
          {!props.compact && <WandSparkles />}
          {direct ? '插入技能' : '技能'}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        data-yo-palette="chat"
        align="start"
        onInteractOutside={onInteractOutside}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className="grid gap-2 p-3 text-xs">
          <strong>{props.label} · 插入技能</strong>
          <p>
            {unavailable ||
              (direct
                ? '当前引擎没有提供技能菜单。'
                : '群消息仅传技能名称，无法绑定技能文件。需要指定技能文件时，请在原生单聊里选择。')}
          </p>
          {!unavailable && !direct && prefix === '$' && (
            <Button
              size="xs"
              onClick={() => {
                notePick()
                setOpen(false)
              }}
            >
              在群草稿插入技能名
            </Button>
          )}
          <Alternative {...props} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function RoomTools(props: RoomProps) {
  const { composerRef, label, attach } = props
  const actions = (
    <>
      <Button
        size="xs"
        variant="outline"
        disabled={!attach}
        onClick={() => {
          const box = composerRef.current
          if (!box?.pickAttachments || !box.acceptsText()) {
            toast.error('请先回到可输入的会话。')
            return
          }
          box.pickAttachments()
        }}
      >
        {!props.compact && <Paperclip />}
        附件
      </Button>
      <Skills {...props} />
      <PlanTool {...props} />
      <GoalTool {...props} />
      {props.direct && props.personId && attach && (
        <ProjectContext personId={props.personId} composerRef={composerRef} />
      )}
    </>
  )
  return props.direct ? (
    <div
      data-yo-tools="direct"
      className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 text-xs"
    >
      <span className="min-w-16 flex-1 truncate text-muted-foreground" title={label}>
        单聊
      </span>
      {actions}
    </div>
  ) : (
    actions
  )
}
