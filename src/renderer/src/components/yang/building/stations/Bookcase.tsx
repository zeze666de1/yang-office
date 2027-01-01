import { useState } from 'react'
import { BookMarked, LibraryBig } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { knowledgeRoom } from '../../../../../../shared/yang-knowledge/room'
import type { KnowledgeScope } from '../../../../../../shared/yang-knowledge'
import { Picker } from '../../knowledge/Picker'
import type { Company } from '../../company/roster'

export function Bookcase({
  company,
  personId,
  projectId,
  apply,
  browse,
  close,
  onCloseAutoFocus
}: {
  company: Company
  personId?: string
  projectId?: string
  apply: (scope: KnowledgeScope) => void
  browse: (scope: Partial<KnowledgeScope>) => void
  close: () => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const [room, setRoom] = useState(projectId ?? '')
  const [owner, setOwner] = useState(personId ?? '')
  const { groups, directory, people, problem } = company
  const topics = groups.flatMap((g) => [
    { id: g.id, name: g.name },
    ...(g.threads ?? []).map((t, i) => ({
      id: t.id,
      name: `${g.name} · ${t.title || `话题 ${i + 1}`}`
    }))
  ])
  const eligible =
    room && !problem
      ? people.filter((p) =>
          knowledgeRoom(groups, directory, {
            personId: p.id,
            projectId: room
          })
        )
      : []
  const selected = eligible.find((p) => p.id === owner)
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        surface="yang-paper"
        className="max-w-[92vw] sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>环形书架</DialogTitle>
          <DialogDescription>
            选同事和话题，蓝书脊指向已夹的原库书签，金书脊连着档案室收到的留版。
          </DialogDescription>
        </DialogHeader>
        <Picker
          label="查哪一单"
          value={topics.some((t) => t.id === room) ? room : ''}
          choices={topics}
          change={setRoom}
        />
        <Picker
          label="谁的书签"
          value={selected?.id ?? ''}
          choices={eligible.map((p) => ({ id: p.id, name: `${p.name} · ${p.department}` }))}
          change={setOwner}
        />
        {!!room && !eligible.length && (
          <p className="text-xs text-muted-foreground">
            未找到可查看这单的在组同事。请到翻档案核对名册和来源。
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!selected}
            onClick={() => {
              if (selected) {
                apply({ personId: selected.id, projectId: room })
              }
            }}
          >
            <BookMarked />
            摆上书架
          </Button>
          <Button
            variant="outline"
            onClick={() => browse({ personId: selected?.id, projectId: room || undefined })}
          >
            <LibraryBig />
            翻档案
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
