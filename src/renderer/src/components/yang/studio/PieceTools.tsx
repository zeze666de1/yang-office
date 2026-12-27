import { Button } from '@/components/ui/button'
import { Choice } from '../company/elements'
import { useCompany } from '../company/roster'
import { GameArt } from '../illustration'
import { botGroupRoom, findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import {
  findPlacement,
  liveLayout,
  seatAssignments,
  type Piece,
  type Space,
  type SpaceEdit,
  type SpaceLayout
} from '../space'
import { chair, dimensions, table } from '../space/geometry'
import { useWorkshopSettings } from '../workshop/preferences'
import { ChangeButton, type WorkTarget } from './index'
import { pieceName } from './RoomBoard'
import { SeatReuse } from './SeatReuse'
import type { StudioProps } from './StudioHost'

type Props = Omit<StudioProps, 'go'> & {
  piece: Piece
  reveal: boolean
  view: Space
  original?: WorkTarget
  visit?: StudioProps['go']
  stage: (edit: SpaceEdit) => boolean
  report: (message: string) => void
  moveTo: (id: string) => void
}

const currentTool: [string, string] = ['current', '已挂的工具']

// Pair only ordinary furniture. Existing work orders, room actions and pinned tools keep their targets.
function deskPartners(piece: Piece, layout: SpaceLayout) {
  const { pieces } = layout.plan
  const available = (p: Piece) => !p.origin && !p.tool && !layout.anchors.has(p.instanceId)
  if (!available(piece)) {
    return
  }
  const fromChair = chair(piece)
  const deskId = fromChair ? piece.parentId : piece.instanceId
  const chairs = pieces.filter(chair)
  const paired = deskId ? chairs.filter((p) => p.parentId === deskId) : []
  if (paired.length) {
    const partner = fromChair ? pieces.find((p) => p.instanceId === deskId) : paired[0]
    if (
      paired.length === 1 &&
      partner &&
      available(partner) &&
      (!fromChair || partner.kindId === 'desk')
    ) {
      return { current: partner, options: [partner] }
    }
    return
  }
  const seated = new Set(chairs.map((p) => p.parentId))
  const options = fromChair
    ? pieces.filter((p) => p.kindId === 'desk' && !seated.has(p.instanceId) && available(p))
    : chairs.filter((p) => !p.parentId && available(p))
  return options.length ? { current: undefined, options } : undefined
}

export function PieceTools({
  place,
  places,
  people,
  piece,
  reveal,
  original,
  visit,
  view,
  stage,
  report,
  moveTo
}: Props) {
  const room = { id: place.id, key: place.key }
  const { instanceId, kindId } = piece
  const company = useCompany()
  const { groups } = company
  const group = place.projectId ? findBotGroupRoom(groups, place.projectId) : undefined
  const channel = group ? botGroupRoom(group.group, group.threadId) : undefined
  const seats = people.filter((p) =>
    place.projectId ? channel?.members.some((m) => m.botId === p.id) : place.seats.includes(p.id)
  )
  const layout = chair(piece) || kindId === 'desk' ? liveLayout(room, view) : undefined
  const partners = layout && deskPartners(piece, layout)
  const assigned =
    (chair(piece) && !piece.personId) || (partners && !chair(piece))
      ? seatAssignments(room, place.seats, view, channel?.members)
      : undefined
  const occupant = seats.find((p) => assigned?.get(p.id)?.instanceId === instanceId)
  const pins = useWorkshopSettings().filter(
    (p) => p.mode === 'pin' && people.some((a) => a.id === p.personId)
  )
  const pin = pins.findIndex(
    (p) => p.id === piece.tool?.itemId && p.personId === piece.tool.personId
  )
  const label = pieceName(kindId)
  return (
    <section className="ys-piece" aria-label={`编辑${label}`}>
      <div className="ys-row">
        <b>{label}</b>
        <Button
          size="sm"
          variant="outline"
          onClick={() => stage({ type: 'rotate', room, instanceId })}
        >
          <GameArt name="back" size={19} />
          转向
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => stage({ type: 'remove', room, instanceId })}
        >
          <GameArt name="bag" size={19} />
          收起
        </Button>
        {original && <ChangeButton target={original} intent="make" />}
      </div>
      <div className="ys-options">
        {chair(piece) && (
          <Choice
            label="工位归属"
            value={piece.personId ?? '-'}
            options={[
              ['-', occupant ? `自动安排 · ${occupant.name}` : '自动安排'],
              ...seats.map((p): [string, string] => [p.id, `${p.name} · ${p.department}`])
            ]}
            onChange={(id) => {
              const member = channel?.members.find((m) => m.botId === id)
              stage({
                type: 'assign',
                room,
                instanceId,
                personId: id === '-' ? undefined : id,
                sessionId: member?.sessionId
              })
            }}
          />
        )}
        {layout && partners && (
          <Choice
            label={chair(piece) ? '配套书桌' : '配套座椅'}
            value={partners.current?.instanceId ?? '-'}
            options={[
              ['-', '单独摆放'],
              ...partners.options.map((p): [string, string] => {
                const owner = seats.find((a) => assigned?.get(a.id)?.instanceId === p.instanceId)
                const name = `${pieceName(p.kindId)} · ${layout.plan.pieces.indexOf(p) + 1}`
                return [p.instanceId, owner ? `${name} · ${owner.name}` : name]
              })
            ]}
            onChange={(id) => {
              const partner = partners.current ?? partners.options.find((p) => p.instanceId === id)
              if (!partner) {
                return
              }
              const [seat, desk] = chair(piece) ? [piece, partner] : [partner, piece]
              stage({
                type: 'move',
                room,
                instanceId: seat.instanceId,
                parentId: id === '-' ? undefined : desk.instanceId,
                x: id === '-' ? seat.x : desk.x,
                y: id === '-' ? seat.y : desk.y - 10
              })
            }}
          />
        )}
        {(table(piece) || dimensions(piece).mount === 'table') && (
          <Choice
            label="常用工具"
            value={pin === -1 ? (piece.tool ? 'current' : '-') : String(pin)}
            options={[
              ['-', '不挂工具'],
              ...(piece.tool && pin === -1 ? [currentTool] : []),
              ...pins.map((p, i): [string, string] => [
                String(i),
                `${people.find((a) => a.id === p.personId)?.name} · ${p.title}`
              ])
            ]}
            onChange={(id) => {
              const p = pins[Number(id)]
              stage({
                type: 'bind',
                room,
                instanceId,
                tool: p
                  ? {
                      itemId: p.id,
                      station: p.station,
                      personId: p.personId,
                      projectId: p.projectId
                    }
                  : undefined
              })
            }}
          />
        )}
        <Choice
          label="搬到别处"
          value="-"
          options={[
            ['-', '留在本间，不搬走'],
            ...places
              .filter((p) => p.id !== room.id)
              .map((p): [string, string] => [p.id, `${p.level} · ${p.title}`])
          ]}
          onChange={(id) => {
            const dest = places.find((p) => p.id === id)
            if (!dest) {
              return
            }
            const to = { id, key: dest.key }
            const spot = findPlacement(to, kindId, view, [piece.x, piece.y], { room, instanceId })
            if (!spot) {
              report('那里放不下，请先腾个位置。')
              return
            }
            const { x, y, parentId } = spot
            if (stage({ type: 'move', room, instanceId, to, x, y, parentId })) {
              moveTo(id)
            }
          }}
        />
      </div>
      {piece.origin && (table(piece) || chair(piece)) && (
        <SeatReuse
          key={instanceId}
          piece={piece}
          reveal={reveal}
          title={place.title}
          company={company}
          space={view}
          go={visit}
        />
      )}
    </section>
  )
}
