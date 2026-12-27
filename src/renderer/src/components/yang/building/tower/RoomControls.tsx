import { Button } from '@/components/ui/button'
import { GameArt } from '../../illustration'
import { findBotGroupRoom } from '../../../../../../shared/bots/bot-group'
import type { Company, OfficePerson } from '../../company/roster'
import type { Navigate, Place } from '../places'
import { MoveIn } from './MoveIn'

type Props = {
  count: number
  active: number
  change: (page: number) => void
  seats: readonly string[]
  place: Place
  roomId?: string
  people: OfficePerson[]
  company: Company
  go: Navigate
}

export function RoomControls(props: Props) {
  const { count, active, change, seats, place, roomId, people, company, go } = props
  const room = place.projectId && roomId ? findBotGroupRoom(company.groups, roomId) : undefined
  const threadId = room?.group.id === place.projectId ? room?.threadId : undefined
  return (
    <>
      {count > 1 && (
        <div className="yo-page">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="上一排工位"
            onClick={() => change((active + count - 1) % count)}
          >
            <GameArt name="back" size={22} />
          </Button>
          工位 {active + 1} / {count}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="下一排工位"
            onClick={() => change((active + 1) % count)}
          >
            <GameArt name="back" className="scale-x-[-1]" size={22} />
          </Button>
        </div>
      )}
      {company.state === 'ready' && !people.length && place.key === 'boss' && (
        <aside className="yo-arrival">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <GameArt name="mail" size={22} />
            老板，楼给你留好了
          </div>
          <p className="my-2 text-xs">点地面走走，电梯能去每个部门。先找位同事，再聊今天的活。</p>
          <div className="flex gap-1">
            <Button size="sm" onClick={() => go('welcome')}>
              <GameArt name="plus" size={22} />
              选班底开张
            </Button>
            <Button size="sm" variant="ghost" onClick={() => go('elevator')}>
              <GameArt name="lift" size={22} />
              逛一圈
            </Button>
          </div>
        </aside>
      )}
      {place.id.startsWith('office/') && company.state === 'ready' ? (
        <MoveIn place={place} company={company} />
      ) : !seats.length && place.departmentId && company.state === 'ready' ? (
        <Button
          variant="outline"
          surface="office-vacancy"
          size="sm"
          onClick={() =>
            go('people', { entry: { tab: 'people', departmentId: place.departmentId } })
          }
        >
          <GameArt name="plus" size={22} />
          给这间办公室添人
        </Button>
      ) : null}
      {place.projectId && (
        <Button
          size="sm"
          surface="office-vacancy"
          onClick={() => go('group', { projectId: threadId ?? place.projectId })}
        >
          <GameArt name="chat" size={22} />
          回项目群
        </Button>
      )}
    </>
  )
}
