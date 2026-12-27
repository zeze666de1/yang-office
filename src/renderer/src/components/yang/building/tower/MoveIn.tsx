import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Choice } from '../../company/elements'
import type { Company } from '../../company/roster'
import { GameArt } from '../../illustration'
import { commitSpace, roomFor, seatInventory, useSpace } from '../../space'
import { staffLabel } from '../../works/identity'
import type { Place } from '../places'

type Props = { place: Place; company: Company }

function MoveForm({ place, company, close }: Props & { close: () => void }) {
  const space = useSpace()
  const [selected, pick] = useState('')
  const [error, report] = useState('')
  const candidates = company.people.filter(
    (p) =>
      p.seated &&
      !place.seats.includes(p.id) &&
      (!place.departmentId || p.profile.departmentId === place.departmentId)
  )
  const { pieces } = roomFor(place, space)
  const { free } = seatInventory(place, place.seats, space)
  const seat = free.find(
    (seat) =>
      !pieces.some(
        (p) =>
          (p.instanceId === seat.parentId || p.parentId === seat.parentId) &&
          p.tool &&
          p.tool.personId !== selected
      )
  )
  const chosen = candidates.find((p) => p.id === selected)

  function move() {
    if (!chosen || !seat) {
      return
    }
    const result = commitSpace(
      { type: 'assign', room: place, instanceId: seat.instanceId, personId: chosen.id },
      space
    )
    if (result.ok) {
      close()
    } else {
      report(result.error)
    }
  }

  return (
    <DialogContent surface="yang-paper" className="max-w-sm">
      <DialogTitle>搬进{place.title}</DialogTitle>
      <DialogDescription>同事将从原办公室搬到这里。部门、项目和会话保持不变。</DialogDescription>
      {!free.length ? (
        <p>没有空闲的成套桌椅。可以先布置房间或在工务间申请工位。</p>
      ) : candidates.length ? (
        <>
          <Choice
            label="在岗同事"
            options={candidates.map((p) => [p.id, staffLabel(company, p.id) ?? p.name])}
            value={selected}
            onChange={pick}
          />
          {chosen && !seat && <p>空桌上有其他同事的工具，请先在布置里移开。</p>}
          <Button size="sm" disabled={!chosen || !seat} onClick={move}>
            安排入座
          </Button>
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <p>暂无可搬进来的同事，先在工牌册安排部门。</p>
      )}
    </DialogContent>
  )
}

export function MoveIn({ place, company }: Props) {
  const [open, toggle] = useState(false)
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <Button variant="outline" surface="office-vacancy" size="sm" onClick={() => toggle(true)}>
        <GameArt name="plus" size={22} />
        搬入同事
      </Button>
      {open && <MoveForm place={place} company={company} close={() => toggle(false)} />}
    </Dialog>
  )
}
