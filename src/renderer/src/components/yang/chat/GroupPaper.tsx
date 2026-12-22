import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { useCompany } from '../company/roster'
import { openInOffice } from '../building/route'
import { headOffice } from '../workshop/use-workshop'
import { PaperNotice } from '../workshop/PaperNotice'

export function GroupPaper({
  group,
  messages
}: {
  group: BotGroup
  messages: readonly BotGroupMessage[]
}) {
  const company = useCompany()
  if (headOffice(company)?.id !== group.id || group.remoteMembers?.length) {
    return null
  }
  const engineers = new Set(
    company.people.filter((p) => p.profile.departmentId === 'eng').map((p) => p.id)
  )
  return (
    <PaperNotice
      transcript={{ group, messages }}
      engineers={engineers}
      onDiscovery={() => openInOffice({ desk: 'discovery', projectId: group.id })}
    />
  )
}
