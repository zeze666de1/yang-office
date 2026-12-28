import { BadgeCheck, CircleAlert, MessageCircleMore, UsersRound } from 'lucide-react'
import { botAgentLabel } from '@/components/bots/bot-presentation'
import { Button } from '@/components/ui/button'
import type { Navigate } from '../building/places'
import { Problem, box, heading, hint, row } from '../company/elements'
import type { Progress } from './opening'

type ReceiptProps = { progress: Progress; go: Navigate; again: () => void }

export function Receipt({ progress, go, again }: ReceiptProps) {
  const { people, room, problem, active, done } = progress
  const hired = people.filter((p) => p.hired)
  return (
    <section className={box} aria-label="开张回执">
      <h3 className={`${row} ${heading}`} role="status">
        {problem ? <CircleAlert className="size-5" /> : <BadgeCheck className="size-5" />}
        {done ? '人到齐了！' : problem ? '进度已保留' : `正在办理 · ${active}`}
      </h3>
      {done && progress.cardAgent && (
        <div className={row}>
          <span>
            工牌已保存到本机。开工前请配置 {botAgentLabel(progress.cardAgent)}，也可以换引擎。
          </span>
          <Button size="sm" onClick={() => go('engines')}>
            去设置本机引擎
          </Button>
        </div>
      )}
      {people.length > 0 && (
        <>
          <p className={hint}>
            已核对 {people.length} 人 · 新聘 {hired.length} 人 · 沿用 {people.length - hired.length}{' '}
            人
          </p>
          <div className={row}>
            {people.map((person) => (
              <Button
                variant="secondary"
                size="sm"
                key={person.id}
                disabled={!!active}
                className="max-w-full"
                onClick={() => go('call', { personId: person.id })}
              >
                <MessageCircleMore />
                <span className="truncate">{person.name}</span>
              </Button>
            ))}
          </div>
        </>
      )}
      {room && (
        <div className="space-y-2">
          <p className={hint}>
            {room.created ? '新建' : '沿用'} · {room.name}
          </p>
          {room.missing.length > 0 && (
            <p className={hint}>
              已保留原群成员。尚未入群的同事有 {room.missing.join('、')}，可在项目里另行邀请。
            </p>
          )}
        </div>
      )}
      <Problem message={problem ?? null} />
      {problem && (
        <p className={hint}>请核对下方名单。已入职的人会留在名册里，继续时只补缺少的岗位。</p>
      )}
      {!active && (
        <div className={row}>
          {room && (
            <Button size="sm" onClick={() => go('group', { projectId: room.id })}>
              <UsersRound /> 进总办群
            </Button>
          )}
          {!!room?.missing.length && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                go('projects', { projectId: room.id, entry: { tab: 'projects', groupId: room.id } })
              }
            >
              查看群成员
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => go('people')}>
            看名册
          </Button>
          {done && (
            <Button size="sm" variant="ghost" onClick={again}>
              再请人
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
