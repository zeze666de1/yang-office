import { Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { botGroupMemberBots } from '../../../../../shared/bots/bot-sidebar-entries'
import type { RequestKind } from '../../../../../shared/yang-company/dispatch'
import { Choice, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import { staffLabel } from './identity'

type Candidate = {
  room: Company['groups'][number]
  manager: Company['bots'][number]
}
type Props = {
  company: Company
  kind: RequestKind
  target: string
  candidates: Candidate[]
  destination?: Candidate
  unavailable: boolean
  blocked: boolean
  suggestion: string
  withSuggestion: string
  setChosen: (id: string) => void
  setDescription: (value: string) => void
  submit: (draft?: 'group') => Promise<void>
  create: () => void
  inspect: (id: string) => void
}

export function ManagerDispatch({
  company,
  kind,
  target,
  candidates,
  destination,
  unavailable,
  blocked,
  suggestion,
  withSuggestion,
  setChosen,
  setDescription,
  submit,
  create,
  inspect
}: Props) {
  const { bots } = company
  return (
    <>
      <Choice
        label="发往总经理所在群"
        value={target}
        onChange={setChosen}
        options={[
          ['-', '选择一个群'],
          ...candidates.map(({ room, manager }): [string, string] => [
            room.id,
            `${room.name} · ${staffLabel(company, manager.id) ?? manager.name}`
          ])
        ]}
      />
      {destination && suggestion && (
        <div className="space-y-2 rounded-lg border p-2 text-xs leading-relaxed">
          <blockquote className="wrap-anywhere">{suggestion}</blockquote>
          <div className={row}>
            <Button
              size="xs"
              variant="outline"
              disabled={withSuggestion.length > 1000}
              onClick={() => setDescription(withSuggestion)}
            >
              把这句填进工单
            </Button>
            <span className={hint}>
              {withSuggestion.length > 1000
                ? '工单放不下这句了，可以先精简上面的说明。'
                : '只带这句，填入后还能改。'}
            </span>
          </div>
        </div>
      )}
      {destination ? (
        <p className={hint}>
          本次只点名「
          {staffLabel(company, destination.manager.id) ?? destination.manager.name}
          」。群内可见 ·{' '}
          {botGroupMemberBots(destination.room, bots)
            .map((b) => staffLabel(company, b.id) ?? b.name)
            .join('、')}
          。不转发私聊或项目正文。
        </p>
      ) : (
        <p className={hint}>
          请选择含一位总经理的本机群。也可新建群，先选总经理，再选工务和使用部门。
        </p>
      )}
      {destination && (
        <p className={hint}>
          {kind === 'conflict'
            ? '由总经理协调人手和工序，再把决定带回原经办人。'
            : kind === 'structure'
              ? '先由总经理核实影响与回退方案。确认要改底层架构时，相关施工暂停，等你决定。'
              : '先请总经理决定是否批准。获批后按本单范围分工，具备试用条件后由使用部门回报。'}
        </p>
      )}
      <div className={row}>
        <Button size="sm" disabled={blocked} onClick={() => void submit()}>
          <Wrench />
          请总经理统筹
        </Button>
        <Button size="sm" variant="outline" disabled={blocked} onClick={() => void submit('group')}>
          保存工务草稿
        </Button>
        <p className={hint}>
          草稿只放进原群输入框，已有内容会保留。点「请总经理统筹」会直接发到所选群。
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={unavailable || bots.length < 2}
          onClick={create}
        >
          组建协调群
        </Button>
        {destination && (
          <Button size="sm" variant="ghost" onClick={() => inspect(destination.room.id)}>
            看原群分工
          </Button>
        )}
      </div>
    </>
  )
}
