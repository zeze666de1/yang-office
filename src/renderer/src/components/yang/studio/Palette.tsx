import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { GameArt } from '../illustration'
import { PieceIcon, RoomLayers } from '../rooms/RoomLayers'
import { floorStyles, pieceKinds, wallStyles } from '../rooms/modules'
import { findPlacement, type Piece, type RoomPlan, type Space, type SpaceEdit } from '../space'
import { ChangeButton, type WorkTarget } from './index'
import { pieceName } from './RoomBoard'

const tabs = [
  ['pieces', '家具', 'work'],
  ['finish', '墙地', 'home'],
  ['storage', '仓库', 'bag']
] as const

type Props = {
  plan: RoomPlan
  title: string
  selected?: Piece
  original?: WorkTarget
  view: Space
  stage: (edit: SpaceEdit) => boolean
  choose: (id: string) => void
  report: (message: string) => void
}
export function Palette({ plan, title, selected, original, view, stage, choose, report }: Props) {
  const [tab, turn] = useState<(typeof tabs)[number][0]>('pieces')
  const [query, search] = useState('')
  const room = { id: plan.id, key: plan.key }
  const target = {
    kind: 'room' as const,
    id: plan.id,
    roomId: plan.id,
    roomKey: plan.key,
    label: title
  }
  const stored = view.storage.filter((p) => !p.parentId)
  const subject = tab === 'pieces' && original ? original : target
  const items =
    tab === 'pieces'
      ? pieceKinds
      : stored.map((p) => ({
          id: p.kindId,
          label: pieceName(p.kindId),
          instanceId: p.instanceId
        }))
  const shown = items.filter((p) => p.label.includes(query.trim()))
  function add(kindId: string, instanceId?: string) {
    const spot = findPlacement(room, kindId, view, selected && [selected.x, selected.y], instanceId)
    if (!spot) {
      report('没找到合适的位置。试试挪开家具，或加一张桌子放桌饰。')
      return
    }
    const { x, y, parentId } = spot
    const edit: SpaceEdit = instanceId
      ? { type: 'restore', room, instanceId, x, y, parentId }
      : { type: 'put', room, piece: spot }
    if (stage(edit)) {
      choose(instanceId ?? spot.instanceId)
    }
  }
  return (
    <aside className="ys-palette" data-empty={tab !== 'finish' && !shown.length}>
      <div className="ys-tabs" role="group" aria-label="布置材料">
        {tabs.map(([id, label, icon]) => (
          <button
            type="button"
            key={id}
            aria-pressed={tab === id}
            onClick={() => {
              search('')
              turn(id)
            }}
          >
            <GameArt name={icon} size={22} />
            {label}
            {id === 'storage' && !!stored.length && ` ${stored.length}`}
          </button>
        ))}
      </div>
      {tab !== 'finish' && (
        <Input
          placeholder={tab === 'storage' ? '找收起的家具' : '找桌子、灯、花盆…'}
          aria-label="搜索家具"
          value={query}
          onChange={(event) => search(event.target.value)}
        />
      )}
      <div className="ys-samples scrollbar-sleek">
        {tab === 'finish' ? (
          (['wall', 'floor'] as const).map((part) => {
            const key = part === 'wall' ? 'wallStyleId' : 'floorStyleId'
            const styles = part === 'wall' ? wallStyles : floorStyles
            return (
              <section key={part}>
                <strong>{part === 'wall' ? '墙面' : '地板'}</strong>
                <div className="ys-swatches">
                  {styles.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={id === plan[key]}
                      onClick={() => stage({ type: 'finish', room, [key]: id })}
                    >
                      <span className="ys-texture" data-part={part}>
                        <RoomLayers roomKey={room.key} finish={{ [key]: id, pieces: [] }} />
                      </span>
                      {label}
                    </button>
                  ))}
                </div>
                <ChangeButton
                  target={{ ...target, part, version: plan[key] }}
                  label={part === 'wall' ? '另做墙面' : '另做地板'}
                />
              </section>
            )
          })
        ) : shown.length ? (
          <div className="ys-swatches">
            {shown.map((p) => {
              const instanceId =
                'instanceId' in p && typeof p.instanceId === 'string' ? p.instanceId : undefined
              return (
                <button
                  type="button"
                  key={instanceId ?? p.id}
                  onClick={() => add(p.id, instanceId)}
                  title={instanceId ? `取出${p.label}` : `试摆${p.label}`}
                >
                  <span className="ys-sprite">
                    <PieceIcon kindId={p.id} />
                  </span>
                  {p.label}
                </button>
              )
            })}
          </div>
        ) : (
          <p>
            {tab === 'storage' && !query
              ? '收起的家具会放在这里。'
              : `没有找到这件家具。可以给${subject.label}提个新想法。`}
          </p>
        )}
      </div>
      <ChangeButton target={subject} intent="make" label="都不对，我来说" />
    </aside>
  )
}
