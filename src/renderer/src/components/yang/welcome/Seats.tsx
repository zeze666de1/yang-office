import { UsersRound } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { BOT_NAME_MAX_LENGTH } from '../../../../../shared/bot-types'
import { BOT_PURPOSE_MAX_LENGTH } from '../../../../../shared/bots/bot-proposal'
import { Choice, Field, box, hint } from '../company/elements'
import type { Company } from '../company/roster'
import type { Seat, Single, Office } from './plan'

type RoomProps = {
  checked: boolean
  toggle: (value: boolean) => void
  options: Office[]
  pick: (id: string) => void
  room?: Office
  lead?: Seat
  loaded: boolean
}

export function Room({ checked, toggle, options, pick, room, lead, loaded }: RoomProps) {
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <Checkbox checked={checked} onCheckedChange={(value) => toggle(value === true)} />
        <UsersRound className="size-4" /> {loaded && !options.length ? '新建总办群' : '总办群'}
      </label>
      {checked && loaded && options.length > 1 && (
        <Choice
          label="选择已有总办群"
          value={room?.id ?? '-'}
          options={[
            ['-', '请选一个群'],
            ...options.map((group): [string, string] => [
              group.id,
              `${group.name} · ${group.members.length} 人 · ${group.id.slice(0, 6)}`
            ])
          ]}
          onChange={pick}
        />
      )}
      {checked && loaded && (
        <p className={hint}>
          {room
            ? `沿用「${room.name}」，保留原成员和主责。新同事可稍后手动邀请。`
            : !options.length && lead
              ? `勾选的同事一起入群，${lead.existing?.name ?? lead.name} 牵头。`
              : ''}
        </p>
      )}
    </div>
  )
}

type HireProps = {
  company: Company
  single: Single
  change: (next: Single) => void
  seat: Seat
}
export function Hire({ company, single, change, seat }: HireProps) {
  return (
    <div className={box}>
      <div className="grid gap-3 @lg:grid-cols-2">
        <Field label="员工姓名">
          <Input
            maxLength={BOT_NAME_MAX_LENGTH}
            placeholder="如 小满"
            value={single.name}
            onChange={(e) => change({ ...single, name: e.target.value })}
          />
        </Field>
        {!seat.existing && (
          <Choice
            label="所属部门"
            value={single.departmentId || '-'}
            options={[
              ['-', '选择部门'],
              ...company.directory.departments.map((d): [string, string] => [d.id, d.name])
            ]}
            onChange={(id) => change({ ...single, departmentId: id })}
          />
        )}
      </div>
      {seat.existing ? (
        <p className={hint}>名册已有「{seat.existing.name}」。保留原工牌、职责、引擎和个人记忆。</p>
      ) : (
        <>
          <Choice
            label="聘用方式"
            value={single.temporary ? 'temporary' : 'regular'}
            options={[
              ['regular', '正式员工'],
              ['temporary', '临时小精灵']
            ]}
            onChange={(value) => change({ ...single, temporary: value === 'temporary' })}
          />
          {single.temporary && (
            <p className={hint}>先领临时工牌。进项目群后可安排工位，转正时保留原身份和经历。</p>
          )}
          <Field label="职责">
            <Textarea
              aria-label="职责"
              maxLength={BOT_PURPOSE_MAX_LENGTH}
              rows={3}
              placeholder="如 核对报价，标出缺项和有效期。"
              value={single.purpose}
              onChange={(e) => change({ ...single, purpose: e.target.value })}
            />
          </Field>
        </>
      )}
    </div>
  )
}
