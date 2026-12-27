import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { useCompany } from '../company/roster'
import { openInOffice } from '../building/route'
import { localHeadOffice } from '../workshop/head-office'
import { usePaperIndicator } from '../workshop/paper-alert'
import { PaperNotice } from '../workshop/PaperNotice'

export function GroupPaper({
  group,
  messages
}: {
  group: BotGroup
  messages: readonly BotGroupMessage[]
}) {
  const company = useCompany()
  const receipt = usePaperIndicator((item) => (item?.room === group.id ? item.at : undefined))
  if (
    group.hostId !== 'local' ||
    group.remoteMembers?.length ||
    localHeadOffice(company)?.id !== group.id
  ) {
    return null
  }
  const engineers = new Set(
    company.people.filter((p) => p.profile.departmentId === 'eng').map((p) => p.id)
  )
  return (
    <PaperNotice
      reportAt={receipt ?? undefined}
      transcript={{ group, messages }}
      engineers={engineers}
      onDiscovery={() => openInOffice({ desk: 'discovery', projectId: group.id })}
    />
  )
}
