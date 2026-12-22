import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/class-names'
import { botAgentLabel } from '@/components/bots/bot-presentation'
import { isBotAgent, type BotAgent } from '../../../../../shared/bot-types'
import { Choice, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import GrowthPortrait from '../growth/Portrait'
import { selectRoles, type Picks, type TeamSeat } from './plan'

type TeamProps = {
  company: Company
  team: TeamSeat[]
  picks: Picks
  onPicks: (value: Picks) => void
  ready: BotAgent[]
}

export function Team({ company, team, picks, onPicks, ready }: TeamProps) {
  const [expanded, setExpanded] = useState<string>()
  const { people } = company
  return (
    <div className="space-y-2">
      <div className={row}>
        <h3 className="mr-auto text-sm font-semibold">先勾岗位</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onPicks(selectRoles(picks, 'nine'))}
        >
          恢复九岗
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onPicks(selectRoles(picks, 'none'))}
        >
          清空勾选
        </Button>
      </div>
      <div className="grid items-start gap-2 @lg:grid-cols-2 @4xl:grid-cols-3">
        {team.map((seat) => {
          const { role, existing, department, name } = seat
          const choice = picks[role] ?? {}
          const selected = !choice.skip
          const open = expanded === role
          const update = (delta: NonNullable<Picks[typeof role]>) =>
            onPicks({ ...picks, [role]: { ...choice, ...delta } })
          const employee = people.find((p) => p.id === existing?.id)
          const description =
            seat.problem ??
            (existing
              ? `沿用 · ${employee?.name ?? existing.name}${existing.paused ? '（已暂停）' : ''}`
              : ready.includes(seat.setup.agent)
                ? `新聘 · ${botAgentLabel(seat.setup.agent)}`
                : '新聘 · 待选引擎')
          return (
            <div
              key={role}
              className={cn(
                'min-w-0 rounded-xl border px-2 py-1.5',
                selected ? 'bg-card shadow-xs' : 'border-dashed bg-muted'
              )}
            >
              <div className="flex items-center gap-1">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                  <Checkbox
                    aria-label={name}
                    checked={selected}
                    onCheckedChange={(v) => update({ skip: v !== true })}
                  />
                  <GrowthPortrait
                    person={employee ?? { id: role, name, department: department.name }}
                    className="size-9"
                  />
                  <span className="min-w-0">
                    <b className="block truncate text-xs">
                      {name}
                      {role === 'works' && ' · 可选'}
                    </b>
                    <span
                      className={cn(
                        'block truncate',
                        hint,
                        seat.problem && selected && 'text-destructive'
                      )}
                      title={description}
                    >
                      {selected ? description : '暂不聘用'}
                    </span>
                  </span>
                </label>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  aria-label={`调整${name}`}
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? undefined : role)}
                >
                  {open ? <ChevronUp /> : <ChevronDown />}
                </Button>
              </div>
              {open && (
                <div className="mt-1.5 grid gap-2 border-t pt-2 pb-1">
                  <p className={hint}>
                    {department.name} · {seat.purpose}
                  </p>
                  {people.length > 0 && (
                    <Choice
                      label="本岗人选"
                      value={choice.botId ?? '-'}
                      options={[
                        ['-', '按名册匹配'],
                        ...people.map((p): [string, string] => [
                          p.id,
                          `${p.name} · ${p.department} · ${p.nativeName === p.name ? p.id.slice(0, 6) : p.nativeName}`
                        ])
                      ]}
                      onChange={(v) => update({ botId: v === '-' ? undefined : v, skip: false })}
                    />
                  )}
                  {existing ? (
                    <p className={hint}>
                      保留原工牌、职责和 {botAgentLabel(existing.agent)} 引擎。
                    </p>
                  ) : (
                    ready.length > 0 && (
                      <Choice
                        label="单独选引擎"
                        value={choice.agent ?? '-'}
                        options={[
                          ['-', '跟随上方设置'],
                          ...ready.map((agent): [string, string] => [agent, botAgentLabel(agent)])
                        ]}
                        onChange={(v) =>
                          update({ agent: isBotAgent(v) ? v : undefined, skip: false })
                        }
                      />
                    )
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
