import type { ComponentProps } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import { useOfficeInbox } from '../chat/inbox-store'
import { useRoomSignals } from '../chat/room-signals'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/profile'
import { useLifeMute, useLifePreferences } from '../life/preferences'
import Directory from './Directory'
import { useBuilding } from './preferences'
import { towerSnapshot } from './tower-state'
import { useRoomSeats } from './use-room-seats'

type Props = Omit<ComponentProps<typeof Directory>, 'tower'> & {
  people: OfficePerson[]
  company: Company
  growth: ReadonlyMap<string, Growth>
}

export default function LiveDirectory({ people, company, growth, ...props }: Props) {
  const seats = useRoomSeats(props.current, people, company)
  const { requests, deliveries } = useOfficeInbox()
  const { seen, opened } = useBuilding()
  const { tempo } = useLifePreferences()
  const muted = useLifeMute()
  const signals = useRoomSignals()
  const time = useNow(4_000)
  const fresh = new Set(
    deliveries.filter((d) => d.recorded > seen && !opened.includes(d.id)).map((d) => d.person)
  )
  const tower = towerSnapshot({
    ...props,
    people,
    growth,
    seats,
    requests,
    fresh,
    muted,
    signals,
    time,
    calm: tempo === 'calm'
  })
  return <Directory {...props} tower={tower} />
}
