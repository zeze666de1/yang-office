import type { Company } from '../company/roster'

export function headOffice({ groups, directory }: Company) {
  const marked = groups.filter((g) =>
    directory.projects.some((p) => p.groupId === g.id && p.kind === 'general' && !p.archivedAt)
  )
  const named = groups.filter((g) => /^(杨氏集团[·•・-]?)?总办群$/.test(g.name.replace(/\s/g, '')))
  return named.length === 1 ? named[0] : marked.length === 1 ? marked[0] : undefined
}

export function localHeadOffice(company: Company) {
  const main = headOffice(company)
  return main?.hostId === 'local' &&
    !main.remoteMembers?.length &&
    !company.directory.projects.some((p) => p.groupId === main.id && p.archivedAt)
    ? main
    : undefined
}
