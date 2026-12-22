import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { Company } from '../company/roster'
import { Journeys, Works } from '../growth/Journal'
import GrowthPortrait from '../growth/Portrait'
import type { Growth } from '../growth/profile'
import { refreshGrowth } from '../growth/use-growth'
import type { Navigate } from './places'

const titles = { board: '项目板', files: '文件架', frame: '作品墙' }

export default function DirectorJournal({
  card,
  journal,
  company,
  growth,
  go,
  close
}: {
  card: Growth
  journal: keyof typeof titles
  company: Company
  growth: ReadonlyMap<string, Growth>
  go: Navigate
  close: () => void
}) {
  const links = {
    onPerson: (personId: string) => go('call', { personId }),
    onProject: (projectId: string) => go('group', { projectId }),
    onDelivery: (projectId: string, itemId: string) => go('gallery', { projectId, itemId }),
    onCompany: (personId?: string) => go('people', { personId }),
    onInvite: (personId: string) => go('projects', { personId })
  }
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        aria-describedby={undefined}
        surface="yang-paper"
        scrollable
        className="max-h-[85vh] max-w-[92vw] sm:max-w-xl"
      >
        <div className="flex items-center gap-2">
          <GrowthPortrait person={card} growth={card} />
          <DialogTitle className="break-all">
            {card.name} · {titles[journal]}
          </DialogTitle>
        </div>
        {journal === 'board' ? (
          <Journeys
            card={card}
            all={growth}
            groups={company.groups}
            select={(personId) => go('growth', { personId })}
            {...links}
          />
        ) : card.deliveriesKnown ? (
          <Works card={card} initialAll={journal === 'files'} {...links} />
        ) : (
          <Button size="sm" variant="outline" onClick={refreshGrowth}>
            重新查找本人的留版
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
