import { Button } from '@/components/ui/button'

type Props = {
  archived: boolean
  id: string
  visit: (id: string) => void
}

export function ProjectRoomButton({ archived, id, visit }: Props) {
  if (archived) {
    return null
  }
  return (
    <Button size="sm" variant="outline" onClick={() => visit(id)}>
      进项目现场
    </Button>
  )
}
