import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { GameArt } from '../illustration'
import type { Navigate, Place } from './places'

function OfficeDoor({ offices, visit }: { offices: Place[]; visit: (next: Place) => void }) {
  const label = (
    <>
      <GameArt name="department" size={24} />
      总监室
    </>
  )
  if (offices.length === 1) {
    return (
      <Button size="sm" variant="ghost" title={offices[0].title} onClick={() => visit(offices[0])}>
        {label}
      </Button>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost">
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        data-yo-portal="offices"
        data-yo-palette="chat"
        className="max-w-xs"
      >
        {offices.map((office) => (
          <DropdownMenuItem key={office.id} onSelect={() => visit(office)}>
            <GameArt name="department" size={22} />
            <span className="min-w-0 wrap-anywhere whitespace-normal">{office.title}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function RoomCompass({
  place,
  home,
  offices,
  go,
  visit
}: {
  place: Place
  home: Place
  offices: Place[]
  go: Navigate
  visit: (next: Place) => void
}) {
  const parent = place.parent
  return (
    <div className="yo-compass">
      {parent ? (
        <Button size="sm" variant="ghost" title={`回${parent.title}`} onClick={() => visit(parent)}>
          <GameArt name="back" size={24} />
          回部门
        </Button>
      ) : offices.length > 0 ? (
        <OfficeDoor offices={offices} visit={visit} />
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => go('elevator')}>
        <GameArt name="lift" size={24} />
        电梯
      </Button>
      {place.id === 'boss' ? (
        <Button variant="ghost" size="sm" onClick={() => go('projects')}>
          <GameArt name="project" size={24} />
          项目清单
        </Button>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => visit(home)}>
          <GameArt name="home" size={24} />
          回办公室
        </Button>
      )}
    </div>
  )
}
